import type { Context } from "hono";

import { sha256Hex } from "./crypto";
import type { ApiWorkerEnvironment } from "./bindings";

const weakEtagPrefixPattern = /^W\//;

export function idempotencyHeaders(replayed: boolean): Record<string, string> {
  return replayed ? { "Idempotency-Replayed": "true" } : {};
}

export function jsonResponse(
  body: unknown,
  status: number,
  requestId: string,
  headers?: HeadersInit,
): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "application/json; charset=utf-8");
  responseHeaders.set("X-Request-ID", requestId);
  return new Response(JSON.stringify(body), {
    headers: responseHeaders,
    status,
  });
}

export function noContentResponse(requestId: string, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("X-Request-ID", requestId);
  return new Response(null, {
    headers: responseHeaders,
    status: 204,
  });
}

export function entityTagMatches(header: string | undefined, current: string): boolean {
  const opaqueTag = (value: string) => value.trim().replace(weakEtagPrefixPattern, "");
  const currentTag = opaqueTag(current);
  return (
    header?.split(",").some((candidate) => {
      const value = candidate.trim();
      return value === "*" || opaqueTag(value) === currentTag;
    }) ?? false
  );
}

export function withCacheControl(response: Response, value: string): Response {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", value);
  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

export function withDefaultCacheControl(response: Response, value: string): Response {
  if (response.headers.has("Cache-Control")) return response;
  return withCacheControl(response, value);
}

export async function conditionalJsonResponse(
  c: Context<ApiWorkerEnvironment>,
  body: unknown,
): Promise<Response> {
  const etag = `"${await sha256Hex(JSON.stringify(body))}"`;
  const requestId = c.get("requestId");
  if (entityTagMatches(c.req.header("If-None-Match"), etag)) {
    return new Response(null, {
      headers: {
        "Cache-Control": "private, no-cache",
        ETag: etag,
        "X-Request-ID": requestId,
      },
      status: 304,
    });
  }
  return jsonResponse(body, 200, requestId, {
    "Cache-Control": "private, no-cache",
    ETag: etag,
  });
}

export function errorResponse(
  requestId: string,
  status: number,
  code: string,
  message: string,
  details: readonly {
    actual?: number;
    code: string;
    constraint?: string;
    field?: string | null;
    limit?: number;
    message: string;
  }[] = [],
  headers?: HeadersInit,
): Response {
  const responseHeaders = new Headers(headers);
  if (!responseHeaders.has("Cache-Control")) {
    responseHeaders.set("Cache-Control", "private, no-store");
  }
  return jsonResponse(
    {
      error: {
        code,
        details,
        issues: details.map((detail) => ({
          actual: detail.actual,
          constraint: detail.constraint ?? detail.code,
          field: detail.field ?? "",
          limit: detail.limit,
          message: detail.message,
        })),
        message,
        request_id: requestId,
        retryable: status === 429 || status >= 500,
      },
    },
    status,
    requestId,
    responseHeaders,
  );
}
