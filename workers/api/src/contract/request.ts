import { Predicate } from "effect";
import type { Context } from "hono";
import { z } from "zod";

import { CoreApiError } from "../api-errors";
import type { ApiWorkerEnvironment } from "../bindings";
import { unknownField } from "./fields";

const JSON_BODY_MAXIMUM_BYTES = 512 * 1024;
const keyRule = "A non-empty Idempotency-Key of at most 200 characters is required.";
const jsonMediaType = "application/json";

export function hasJsonContentType(request: Request): boolean {
  return (
    request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase() === jsonMediaType
  );
}

// The key rule of every `/api/v1` mutation: trimmed, 1 to 200 characters.
export const sharedIdempotencyKey = z.string().trim().min(1, keyRule).max(200, keyRule);

async function readBoundedJsonBody(request: Request): Promise<string> {
  const declaredLengthHeader = request.headers.get("Content-Length");
  if (declaredLengthHeader !== null) {
    const declaredLength = Number(declaredLengthHeader);
    if (
      !Number.isSafeInteger(declaredLength) ||
      declaredLength < 0 ||
      declaredLength > JSON_BODY_MAXIMUM_BYTES
    ) {
      throw new CoreApiError(
        413,
        "payload_too_large",
        "The request body exceeds the 512 KiB limit.",
      );
    }
  }
  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > JSON_BODY_MAXIMUM_BYTES) {
    throw new CoreApiError(413, "payload_too_large", "The request body exceeds the 512 KiB limit.");
  }
  return body;
}

export async function jsonBody(
  c: Context<ApiWorkerEnvironment>,
  optional = false,
): Promise<object> {
  let raw: string;
  try {
    raw = await readBoundedJsonBody(c.req.raw);
  } catch (cause) {
    if (cause instanceof CoreApiError) throw cause;
    throw new CoreApiError(400, "invalid_request", "The request body must be valid JSON.");
  }
  try {
    if (optional && !raw.trim()) return {};
    if (!hasJsonContentType(c.req.raw)) {
      throw new CoreApiError(
        415,
        "unsupported_media_type",
        "The request body must use Content-Type application/json.",
      );
    }
    const value: unknown = JSON.parse(raw);
    if (!Predicate.isObject(value)) {
      throw new TypeError("body is not an object");
    }
    return value;
  } catch (cause) {
    if (cause instanceof CoreApiError) throw cause;
    throw new CoreApiError(400, "invalid_request", "The request body must be valid JSON.");
  }
}

export function matchRouteParams(pattern: string, path: string): Map<string, string> {
  const patternSegments = pattern.split("/");
  const pathSegments = path.split("/");
  const params = new Map<string, string>();
  if (patternSegments.length !== pathSegments.length) return params;
  for (let index = 0; index < patternSegments.length; index += 1) {
    const segment = patternSegments[index] ?? "";
    if (!segment.startsWith(":")) continue;
    const name = segment.slice(1).split("{", 1)[0] ?? "";
    if (name.length === 0) continue;
    const raw = pathSegments[index] ?? "";
    try {
      params.set(name, decodeURIComponent(raw));
    } catch {
      params.set(name, raw);
    }
  }
  return params;
}

export function rejectUnknownKeys(body: object, allowed: readonly string[]): void {
  const allowedKeys = new Set(allowed);
  if (Object.keys(body).some((key) => !allowedKeys.has(key))) {
    throw new CoreApiError(422, "validation_error", unknownField);
  }
}
