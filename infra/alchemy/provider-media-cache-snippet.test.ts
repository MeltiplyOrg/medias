import { afterEach, expect, test } from "bun:test";

import {
  providerMediaCacheSnippetCode,
  providerMediaCacheSnippetExpression,
  providerMediaCacheSnippetFetch,
  providerMediaCacheSnippetLimits,
} from "./provider-media-cache-snippet";

const originalFetch = globalThis.fetch;
const originalCaches = globalThis.caches;

afterEach(() => {
  globalThis.fetch = originalFetch;
  Object.defineProperty(globalThis, "caches", { configurable: true, value: originalCaches });
});

class MemoryCache {
  readonly entries = new Map<string, { expiresAt: number; response: Response }>();

  async match(input: RequestInfo | URL): Promise<Response | undefined> {
    const key = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.response.clone();
  }

  async put(input: RequestInfo | URL, response: Response): Promise<void> {
    const key = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const maxAge = /(?:^|,\s*)max-age=(\d+)/.exec(response.headers.get("Cache-Control") ?? "");
    if (!maxAge) return;
    this.entries.set(key, {
      expiresAt: Date.now() + Number(maxAge[1]) * 1000,
      response: response.clone(),
    });
  }
}

function installHarness(response: () => Response | Promise<Response>) {
  let upstreamRequests = 0;
  const cache = new MemoryCache();
  const waits: Promise<unknown>[] = [];
  globalThis.fetch = (async () => {
    upstreamRequests += 1;
    return response();
  }) as unknown as typeof fetch;
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: { default: cache },
  });
  const ctx = {
    waitUntil(promise: Promise<unknown>) {
      waits.push(Promise.resolve(promise));
    },
  } as unknown as ExecutionContext;
  return {
    cache,
    ctx,
    flush: () => Promise.all(waits),
    requests: () => upstreamRequests,
  };
}

function mediaUrl(expiresAt: number, suffix = "") {
  return `https://app.medias.test/api/v1/provider-media/org-1/asset-1/video.mp4?expires=${expiresAt}&signature=${"a".repeat(43)}${suffix}`;
}

function videoResponse(headers?: HeadersInit) {
  return new Response("video-bytes", {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Length": "11",
      "Content-Type": "video/mp4",
      "X-Request-ID": "upstream-request-id",
      ...headers,
    },
    status: 200,
  });
}

test("cacheable signed provider-media responses bypass upstream on repeat hits", async () => {
  const harness = installHarness(() => videoResponse());
  const url = mediaUrl(Math.floor(Date.now() / 1000) + 3600);
  const first = await providerMediaCacheSnippetFetch(new Request(url), undefined, harness.ctx);
  expect(first.headers.get("X-Medias-Edge-Cache")).toBe("miss");
  expect(first.headers.get("Cache-Control")).toBe("private, no-store");
  expect(first.headers.get("X-Request-ID")).toBe("upstream-request-id");
  expect(await first.text()).toBe("video-bytes");
  await harness.flush();

  const encodedPathUrl = url.replaceAll("video.mp4", "%76%69%64%65%6f%2e%6d%70%34");
  const second = await providerMediaCacheSnippetFetch(
    new Request(`${encodedPathUrl}&ignored=cache-key`, {
      headers: { "X-Request-ID": "edge-client-request" },
    }),
    undefined,
    harness.ctx,
  );
  expect(second.headers.get("X-Medias-Edge-Cache")).toBe("hit");
  expect(second.headers.get("Cache-Control")).toBe("private, no-store");
  expect(second.headers.get("X-Request-ID")).toBe("edge-client-request");
  expect(await second.text()).toBe("video-bytes");
  expect(harness.requests()).toBe(1);
});

test("cache storage failure does not break the upstream response", async () => {
  const harness = installHarness(() => videoResponse());
  harness.cache.put = () => Promise.reject(new Error("cache unavailable"));
  const response = await providerMediaCacheSnippetFetch(
    new Request(mediaUrl(Math.floor(Date.now() / 1000) + 3600)),
    undefined,
    harness.ctx,
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("X-Medias-Edge-Cache")).toBe("miss");
  expect(await response.text()).toBe("video-bytes");
  await harness.flush();
  expect(harness.requests()).toBe(1);
});

test("expired, ranged, failed, and oversized responses always reach upstream uncached", async () => {
  const future = Math.floor(Date.now() / 1000) + 3600;
  const cases: {
    headers?: HeadersInit;
    response: () => Response;
    url: string;
  }[] = [
    {
      headers: undefined,
      response: () => videoResponse(),
      url: mediaUrl(Math.floor(Date.now() / 1000) - 60),
    },
    {
      headers: { Range: "bytes=0-10" },
      response: () => videoResponse(),
      url: mediaUrl(future),
    },
    {
      headers: { Origin: "https://app.medias.test" },
      response: () => videoResponse(),
      url: mediaUrl(future),
    },
    {
      headers: undefined,
      response: () =>
        videoResponse({
          "Content-Length": String(providerMediaCacheSnippetLimits.maximumCacheableBytes + 1),
        }),
      url: mediaUrl(future),
    },
    {
      headers: undefined,
      response: () => new Response("missing", { status: 404 }),
      url: mediaUrl(future),
    },
  ];
  for (const item of cases) {
    const harness = installHarness(item.response);
    for (let index = 0; index < 2; index += 1) {
      const response = await providerMediaCacheSnippetFetch(
        new Request(item.url, { headers: item.headers }),
        undefined,
        harness.ctx,
      );
      expect(response.headers.get("X-Medias-Edge-Cache")).toBe("bypass");
      await response.arrayBuffer();
    }
    await harness.flush();
    expect(harness.requests()).toBe(2);
  }
});

test("generated Snippet module is executable and scoped to provider-media GETs", async () => {
  expect(new Blob([providerMediaCacheSnippetCode]).size).toBeLessThan(32 * 1024);
  const bytes = new TextEncoder().encode(providerMediaCacheSnippetCode);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const module = (await import(`data:text/javascript;base64,${btoa(binary)}`)) as {
    default?: { fetch?: unknown };
  };
  expect(typeof module.default?.fetch).toBe("function");
  expect(providerMediaCacheSnippetExpression("staging.medias.meltiply.com")).toBe(
    '(http.host eq "staging.medias.meltiply.com" and starts_with(http.request.uri.path, "/api/v1/provider-media/") and http.request.method eq "GET")',
  );
});
