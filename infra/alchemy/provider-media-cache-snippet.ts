import { PROVIDER_MEDIA_ROUTE_PREFIX } from "../../packages/domain/src/index";

export const providerMediaCacheSnippetLimits = {
  maximumCacheableBytes: 128 * 1024 * 1024,
  maximumTtlSeconds: 60,
  routePrefix: PROVIDER_MEDIA_ROUTE_PREFIX,
} as const;

export async function providerMediaCacheSnippetFetch(
  request: Request,
  _env: unknown,
  ctx: ExecutionContext,
): Promise<Response> {
  const requestIdPattern = /^[A-Za-z0-9._:-]{8,128}$/;
  const passThrough = async () => {
    const response = await fetch(request);
    const headers = new Headers(response.headers);
    headers.set("X-Medias-Edge-Cache", "bypass");
    return new Response(response.body, {
      headers,
      status: response.status,
      statusText: response.statusText,
    });
  };
  if (
    request.method !== "GET" ||
    !new URL(request.url).pathname.startsWith(providerMediaCacheSnippetLimits.routePrefix) ||
    request.headers.has("Range") ||
    request.headers.has("Origin") ||
    request.headers.has("Authorization") ||
    request.headers.has("Cookie")
  ) {
    return passThrough();
  }
  const url = new URL(request.url);
  const expires = url.searchParams.get("expires");
  const signature = url.searchParams.get("signature");
  const expiresAt = Number(expires);
  const ttl = Math.min(
    providerMediaCacheSnippetLimits.maximumTtlSeconds,
    expiresAt - Math.floor(Date.now() / 1000),
  );
  if (!Number.isSafeInteger(expiresAt) || ttl <= 0 || !expires || !signature) {
    return passThrough();
  }
  const canonicalPath = url.pathname
    .split("/")
    .map((segment) => {
      try {
        return encodeURIComponent(decodeURIComponent(segment));
      } catch {
        return segment;
      }
    })
    .join("/");
  const canonical = new URL(url.origin + canonicalPath);
  canonical.searchParams.set("expires", expires);
  canonical.searchParams.set("signature", signature);
  const cacheKey = canonical.toString();
  type EdgeCacheStorage = CacheStorage & { default: Cache };
  const isEdgeCacheStorage = (value: CacheStorage): value is EdgeCacheStorage => "default" in value;
  if (!isEdgeCacheStorage(caches)) {
    return passThrough();
  }
  const cache = caches.default;
  let cached: Response | undefined;
  try {
    cached = await cache.match(cacheKey);
  } catch {
    cached = undefined;
  }
  if (cached) {
    const incomingRequestId = request.headers.get("X-Request-ID")?.trim();
    const headers = new Headers(cached.headers);
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Medias-Edge-Cache", "hit");
    headers.set(
      "X-Request-ID",
      incomingRequestId && requestIdPattern.test(incomingRequestId)
        ? incomingRequestId
        : crypto.randomUUID(),
    );
    return new Response(cached.body, {
      headers,
      status: cached.status,
      statusText: cached.statusText,
    });
  }
  const response = await fetch(request);
  const responseHeaders = new Headers(response.headers);
  const contentLength = responseHeaders.get("Content-Length");
  const size = contentLength === null ? Number.NaN : Number(contentLength);
  if (
    response.status !== 200 ||
    !Number.isSafeInteger(size) ||
    size < 0 ||
    size > providerMediaCacheSnippetLimits.maximumCacheableBytes
  ) {
    responseHeaders.set("X-Medias-Edge-Cache", "bypass");
    return new Response(response.body, {
      headers: responseHeaders,
      status: response.status,
      statusText: response.statusText,
    });
  }
  const storedHeaders = new Headers(response.headers);
  storedHeaders.set("Cache-Control", `public, max-age=${ttl}`);
  storedHeaders.delete("CF-Cache-Status");
  storedHeaders.delete("CF-Ray");
  storedHeaders.delete("X-Medias-Edge-Cache");
  storedHeaders.delete("X-Request-ID");
  const stored = new Response(response.clone().body, {
    headers: storedHeaders,
    status: response.status,
    statusText: response.statusText,
  });
  ctx.waitUntil(
    Promise.resolve()
      .then(() => cache.put(cacheKey, stored))
      .catch(() =>
        Promise.resolve()
          .then(() => stored.body?.cancel())
          .catch(() => undefined),
      ),
  );
  responseHeaders.set("X-Medias-Edge-Cache", "miss");
  return new Response(response.body, {
    headers: responseHeaders,
    status: response.status,
    statusText: response.statusText,
  });
}

export const providerMediaCacheSnippetCode = `const providerMediaCacheSnippetLimits = ${JSON.stringify(
  providerMediaCacheSnippetLimits,
)};

${providerMediaCacheSnippetFetch.toString()}

export default { fetch: providerMediaCacheSnippetFetch };
`;

export function providerMediaCacheSnippetExpression(hostname: string): string {
  return `(http.host eq ${JSON.stringify(hostname)} and starts_with(http.request.uri.path, ${JSON.stringify(providerMediaCacheSnippetLimits.routePrefix)}) and http.request.method eq "GET")`;
}
