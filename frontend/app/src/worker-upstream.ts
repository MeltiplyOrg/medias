import { createRequestId } from "@meltiply/observability";

const sessionCookiePattern = /^(?:__Secure-|__Host-)?better-auth\.session_token$/;
const forwardedOriginHeader = "x-meltiply-forwarded-origin";
const forwardedFetchModeHeader = "x-meltiply-fetch-mode";
const operationalProbePathPattern = /^\/(?:healthz|metrics|ready|version)(?:\/|$)/;

interface WorkerUpstreamEnv {
  API?: { fetch(request: Request): Promise<Response> };
  API_ORIGIN?: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
  ENVIRONMENT?: string;
}

interface ApiUpstreamTarget {
  binding?: WorkerUpstreamEnv["API"];
  request: Request;
}

export function standardErrorResponse(status: 404 | 405, code: string, message: string): Response {
  const requestId = createRequestId();
  return Response.json(
    {
      error: {
        code,
        details: [],
        issues: [],
        message,
        request_id: requestId,
        retryable: false,
      },
    },
    {
      headers: {
        ...(status === 405 ? { Allow: "GET, HEAD" } : {}),
        "Cache-Control": "no-store",
        "X-Request-ID": requestId,
      },
      status,
    },
  );
}

function isPublicApiPath(pathname: string): boolean {
  return pathname === "/api/v1" || pathname.startsWith("/api/v1/");
}

function stripBetterAuthCookies(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const kept = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter((part) => {
      if (part.length === 0) return false;
      const name = part.split("=", 1)[0]?.trim() ?? "";
      return !sessionCookiePattern.test(name);
    });
  return kept.length > 0 ? kept.join("; ") : null;
}

export function requestWithForwardedOrigin(request: Request, env: WorkerUpstreamEnv): Request {
  const forwardedOrigin = request.headers.get(forwardedOriginHeader);
  if (!forwardedOrigin) return request;
  const headers = new Headers(request.headers);
  headers.delete(forwardedOriginHeader);
  if (env.ENVIRONMENT === "selfhost" && !headers.has("Origin")) {
    headers.set("Origin", forwardedOrigin);
  }
  return new Request(request, { headers });
}

function hiddenPath(pathname: string): boolean {
  return pathname.split("/").some((segment) => {
    try {
      const decoded = decodeURIComponent(segment);
      return decoded.length > 1 && decoded.startsWith(".");
    } catch {
      return true;
    }
  });
}

function pathHasExtension(pathname: string): boolean {
  const finalSegment = pathname.split("/").at(-1) ?? "";
  return finalSegment.includes(".");
}

function allowsSpaFallback(pathname: string): boolean {
  return (
    pathname !== "/assets" &&
    !pathname.startsWith("/assets/") &&
    !hiddenPath(pathname) &&
    !operationalProbePathPattern.test(pathname) &&
    !pathHasExtension(pathname)
  );
}

function withoutBody(response: Response): Response {
  return new Response(null, {
    headers: response.headers,
    status: response.status,
    statusText: response.statusText,
  });
}

async function spaShell(request: Request, env: WorkerUpstreamEnv, url: URL): Promise<Response> {
  const headers = new Headers(request.headers);
  for (const name of ["if-match", "if-modified-since", "if-none-match", "if-range", "range"]) {
    headers.delete(name);
  }
  const response = await env.ASSETS.fetch(
    new Request(new URL("/index.html", url), { headers, method: "GET" }),
  );
  return request.method === "HEAD" ? withoutBody(response) : response;
}

function assetNotFoundResponse(): Response {
  return standardErrorResponse(404, "not_found", "The route was not found.");
}

export async function serveAssets(
  request: Request,
  env: WorkerUpstreamEnv,
  url: URL,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return standardErrorResponse(405, "method_not_allowed", "The method is not allowed.");
  }
  const response = await env.ASSETS.fetch(request);
  if (response.status !== 404) return response;
  const forwardedFetchMode =
    env.ENVIRONMENT === "selfhost" ? request.headers.get(forwardedFetchModeHeader) : null;
  const fetchMode = forwardedFetchMode ?? request.headers.get("Sec-Fetch-Mode");
  if (
    allowsSpaFallback(url.pathname) &&
    (fetchMode === "navigate" ||
      (fetchMode === null && request.headers.get("Sec-Fetch-Dest") === null))
  ) {
    return spaShell(request, env, url);
  }
  return assetNotFoundResponse();
}

export function apiUpstreamRequest(
  request: Request,
  env: WorkerUpstreamEnv,
  url: URL,
): ApiUpstreamTarget {
  const headers = new Headers(request.headers);
  if (isPublicApiPath(url.pathname)) {
    const stripped = stripBetterAuthCookies(headers.get("Cookie"));
    if (stripped === null) {
      headers.delete("Cookie");
    } else {
      headers.set("Cookie", stripped);
    }
  }

  const init: RequestInit = {
    body: request.body,
    headers,
    method: request.method,
    redirect: "manual",
    ...(request.body ? { duplex: "half" } : {}),
  };

  if (env.API_ORIGIN) {
    const target = new URL(`${url.pathname}${url.search}`, env.API_ORIGIN);
    return { request: new Request(target, init) };
  }
  if (env.API) {
    return { binding: env.API, request: new Request(request.url, init) };
  }
  throw new Error("API upstream is not configured");
}
