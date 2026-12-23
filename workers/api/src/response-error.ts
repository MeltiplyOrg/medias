import { z } from "zod";

const errorBodyProbeBytes = 8 * 1024;
const responseErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
  }),
});

export interface ResponseErrorEnvelope {
  readonly code: string;
  readonly message?: string;
}

async function readResponseBodyWithinLimit(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array | undefined> {
  const stream = response.clone().body;
  if (!stream) return undefined;
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let buffered = 0;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      const value: unknown = result.value;
      if (!(value instanceof Uint8Array)) continue;
      buffered += value.byteLength;
      if (buffered > maxBytes) return undefined;
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(buffered);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function responseErrorEnvelope(
  response: Response,
): Promise<ResponseErrorEnvelope | undefined> {
  if (
    response.status < 400 ||
    !response.headers.get("Content-Type")?.includes("application/json")
  ) {
    return undefined;
  }
  const declaredLength = Number(response.headers.get("Content-Length"));
  if (
    Number.isSafeInteger(declaredLength) &&
    (declaredLength < 0 || declaredLength > errorBodyProbeBytes)
  ) {
    return undefined;
  }
  try {
    const bytes = await readResponseBodyWithinLimit(response, errorBodyProbeBytes);
    if (!bytes) return undefined;
    const parsed = responseErrorEnvelopeSchema.safeParse(
      JSON.parse(new TextDecoder().decode(bytes)),
    );
    if (!parsed.success) return undefined;
    const { code, message } = parsed.data.error;
    return message === undefined ? { code } : { code, message };
  } catch {
    return undefined;
  }
}

export async function responseErrorCode(response: Response): Promise<string | undefined> {
  return (await responseErrorEnvelope(response))?.code;
}
