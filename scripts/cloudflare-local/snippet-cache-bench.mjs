import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";

import { Miniflare, convertV4MiniflareOptions } from "miniflare";

import { providerMediaCacheSnippetCode } from "../../infra/alchemy/provider-media-cache-snippet.ts";
import { configureLogSampling } from "../../packages/observability/src/log.ts";
import { signProviderMediaUrl } from "../../packages/storage/src/provider-media.ts";
import { workerCompatibilityDate } from "../lib/worker-compatibility.ts";
import { createApiApp } from "../../workers/api/src/app.ts";

const clientRequests = 20;
const secret = "provider-media-snippet-bench-secret";
const key = "org-1/asset-1/video.mp4";
const appOrigin = "https://snippet.medias.test";
const bytes = new Uint8Array(1024 * 1024);
for (let index = 0; index < bytes.length; index += 1) bytes[index] = index % 251;
const expectedHash = createHash("sha256").update(bytes).digest("hex");

let objectReads = 0;
let upstreamRequests = 0;

function resetCounters() {
  objectReads = 0;
  upstreamRequests = 0;
}

function countingBucket(bucket) {
  return new Proxy(bucket, {
    get(target, property, receiver) {
      if (property === "get") {
        return async (...args) => {
          objectReads += 1;
          assert.equal(args[0], key);
          const object = await target.get(...args);
          if (!object) return null;
          return {
            arrayBuffer: () => object.arrayBuffer(),
            body: new Blob([await object.arrayBuffer()]).stream(),
            checksums: object.checksums,
            etag: object.etag,
            httpMetadata: object.httpMetadata,
            key: object.key,
            size: object.size,
            uploaded: object.uploaded,
          };
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

const env = {
  ALLOWED_ORIGINS: appOrigin,
  APP_URL: appOrigin,
  ASSETS: undefined,
  ENVIRONMENT: "test",
  TOKEN_ENCRYPTION_KEY: secret,
  VERSION: "snippet-cache-bench",
};
const app = createApiApp();
configureLogSampling(0);

function useObjectStorage(bucket) {
  env.ASSETS = countingBucket(bucket);
}

async function upstream(request) {
  upstreamRequests += 1;
  const url = new URL(request.url);
  const body =
    request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  return app.request(
    `${url.pathname}${url.search}`,
    {
      headers: new Headers(request.headers),
      method: request.method,
      ...(body === undefined ? {} : { body }),
    },
    env,
  );
}

function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

function round(value) {
  return Math.round(value * 100) / 100;
}

async function responseHash(response) {
  return createHash("sha256")
    .update(Buffer.from(await response.arrayBuffer()))
    .digest("hex");
}

async function timed(fetcher, input, init) {
  const startedAt = performance.now();
  const response = await fetcher(input, init);
  const elapsed = performance.now() - startedAt;
  assert.equal(response.status, 200);
  assert.equal(await responseHash(response), expectedHash);
  return { elapsed, response };
}

async function measureDirect(url) {
  resetCounters();
  const latencies = [];
  for (let index = 0; index < clientRequests; index += 1) {
    const result = await timed((input) => upstream(new Request(input)), url);
    latencies.push(result.elapsed);
  }
  return {
    latencyMedianMs: round(median(latencies)),
    latencyTotalMs: round(latencies.reduce((total, value) => total + value, 0)),
    objectReads,
    upstreamRequests,
  };
}

async function waitForStored(cache, key) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await cache.match(key)) return;
    await delay(5);
  }
  throw new Error("the Snippet did not finish storing the cacheable response");
}

async function measureSnippet(snippetWorker, cache, url) {
  resetCounters();
  const latencies = [];
  let hits = 0;
  const first = await timed((input) => snippetWorker.fetch(input), url);
  assert.equal(first.response.headers.get("X-Medias-Edge-Cache"), "miss");
  latencies.push(first.elapsed);
  await waitForStored(cache, url);
  for (let index = 1; index < clientRequests; index += 1) {
    const result = await timed((input) => snippetWorker.fetch(input), url);
    if (result.response.headers.get("X-Medias-Edge-Cache") === "hit") hits += 1;
    latencies.push(result.elapsed);
  }
  return {
    cacheHits: hits,
    hitLatencyMedianMs: round(median(latencies.slice(1))),
    latencyMedianMs: round(median(latencies)),
    latencyTotalMs: round(latencies.reduce((total, value) => total + value, 0)),
    objectReads,
    upstreamRequests,
  };
}

async function expectUncached(snippetWorker, url, init, expectedStatus) {
  resetCounters();
  for (let index = 0; index < 2; index += 1) {
    const response = await snippetWorker.fetch(url, init);
    assert.equal(response.status, expectedStatus);
    assert.equal(response.headers.get("X-Medias-Edge-Cache"), "bypass");
    await response.arrayBuffer();
  }
  assert.equal(upstreamRequests, 2);
  return objectReads;
}

const signedUrl = await signProviderMediaUrl({
  appUrl: appOrigin,
  expiresAtSeconds: Math.floor(Date.now() / 1000) + 3600,
  key,
  secret,
});
assert.ok(signedUrl);

const runtime = new Miniflare(
  convertV4MiniflareOptions({
    cf: {},
    host: "127.0.0.1",
    logRequests: false,
    port: 0,
    telemetry: { enabled: false },
    workers: [
      {
        cacheAPI: true,
        compatibilityDate: workerCompatibilityDate(),
        compatibilityFlags: [],
        modules: true,
        name: "provider-media-cache-snippet",
        outboundService: upstream,
        script: providerMediaCacheSnippetCode,
      },
      {
        compatibilityDate: workerCompatibilityDate(),
        compatibilityFlags: [],
        modules: true,
        name: "provider-media-cache-r2-fixture",
        r2Buckets: {
          ASSETS: {
            id: "provider-media-cache-bench-assets",
            s3Credentials: { accessKeyId: "bench-access", secretAccessKey: "bench-secret" },
          },
        },
        script: "export default {};",
      },
    ],
  }),
);

try {
  await runtime.ready;
  const snippetWorker = await runtime.getWorker("provider-media-cache-snippet");
  const caches = await runtime.getCaches();
  const bindings = await runtime.getBindings("provider-media-cache-r2-fixture");
  await bindings.ASSETS.put(key, bytes, { httpMetadata: { contentType: "video/mp4" } });
  useObjectStorage(bindings.ASSETS);
  const direct = await measureDirect(signedUrl);
  const snippet = await measureSnippet(snippetWorker, caches.default, signedUrl);
  assert.equal(direct.upstreamRequests, clientRequests);
  assert.equal(direct.objectReads, clientRequests);
  assert.equal(snippet.upstreamRequests, 1);
  assert.equal(snippet.objectReads, 1);
  assert.equal(snippet.cacheHits, clientRequests - 1);

  const expiredUrl = await signProviderMediaUrl({
    appUrl: appOrigin,
    expiresAtSeconds: Math.floor(Date.now() / 1000) - 60,
    key,
    secret,
  });
  assert.ok(expiredUrl);
  assert.equal(await expectUncached(snippetWorker, expiredUrl, undefined, 403), 0);

  const tamperedUrl = await signProviderMediaUrl({
    appUrl: appOrigin,
    expiresAtSeconds: Math.floor(Date.now() / 1000) + 3600,
    key,
    secret: "wrong-provider-media-secret",
  });
  assert.ok(tamperedUrl);
  assert.equal(await expectUncached(snippetWorker, tamperedUrl, undefined, 403), 0);
  assert.equal(
    await expectUncached(
      snippetWorker,
      signedUrl,
      { headers: { Range: "bytes=0-99" }, method: "GET" },
      200,
    ),
    2,
  );

  const upstreamReduction = 100 - (snippet.upstreamRequests / direct.upstreamRequests) * 100;
  const objectReadReduction = 100 - (snippet.objectReads / direct.objectReads) * 100;
  const totalLatencyReduction = 100 - (snippet.latencyTotalMs / direct.latencyTotalMs) * 100;
  const result = {
    bytesPerResponse: bytes.byteLength,
    clientRequests,
    direct,
    improvement: {
      objectReadReductionPercent: round(objectReadReduction),
      totalLatencyReductionPercent: round(totalLatencyReduction),
      upstreamRequestReductionPercent: round(upstreamReduction),
    },
    snippet,
  };
  console.log(JSON.stringify(result, null, 2));
} finally {
  await runtime.dispose();
}
