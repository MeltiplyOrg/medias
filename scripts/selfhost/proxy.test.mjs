import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import test from "node:test";
import { gzipSync, gunzipSync } from "node:zlib";

import { createProxyHandler } from "./proxy.mjs";
import { accessKeyId, secretAccessKey, signPresigned } from "./r2-s3-signing.test-support.mjs";

async function startProxy(runtime, { appUrl, objectStorage, r2Credentials, trustedIngress } = {}) {
  let handler;
  const server = createServer((incoming, outgoing) => {
    void handler(incoming, outgoing, { trustedIngress });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  handler = createProxyHandler({
    appUrl: appUrl ?? `http://127.0.0.1:${port}`,
    objectStorage,
    proxySecret: "proxy-test-secret",
    r2Credentials,
    runtime,
  });
  return {
    port,
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
      }),
  };
}

function rawRequest(port, { headers = {}, method = "GET", path = "/" } = {}) {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      {
        headers,
        host: "127.0.0.1",
        method,
        path,
        port,
      },
      (incoming) => {
        const chunks = [];
        incoming.on("data", (chunk) => chunks.push(chunk));
        incoming.on("end", () =>
          resolve({
            body: Buffer.concat(chunks),
            headers: incoming.headers,
            status: incoming.statusCode,
          }),
        );
      },
    );
    outgoing.on("error", reject);
    outgoing.end();
  });
}

test("proxy forwards canonical client metadata and streams gzip compressed text", async (t) => {
  const body = `<html>${"compression probe ".repeat(500)}</html>`;
  const upstreamRequests = [];
  const runtime = {
    api: { fetch: async () => new Response(null, { status: 404 }) },
    app: {
      fetch: async (upstream) => {
        upstreamRequests.push(upstream);
        return new Response(body, {
          headers: {
            "content-type": "text/html; charset=utf-8",
            etag: '"html-v1"',
          },
        });
      },
    },
    storage: { fetch: async () => new Response(null, { status: 404 }) },
  };
  const proxy = await startProxy(runtime, { trustedIngress: "proxy" });
  t.after(proxy.close);

  const response = await rawRequest(proxy.port, {
    headers: {
      "accept-encoding": "gzip",
      origin: `http://127.0.0.1:${proxy.port}`,
      "sec-fetch-mode": "navigate",
      "x-forwarded-for": "198.51.100.10, 203.0.113.20",
    },
    path: "/sign-in",
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers["content-encoding"], "gzip");
  assert.match(response.headers.vary, /accept-encoding/i);
  assert.equal(response.headers.etag, 'W/"html-v1-gzip"');
  assert.match(response.headers["content-security-policy"], /frame-ancestors 'none'/);
  assert.ok(response.body.byteLength < Buffer.byteLength(body) * 0.2);
  assert.equal(gunzipSync(response.body).toString(), body);

  assert.equal(upstreamRequests.length, 1);
  const upstream = upstreamRequests[0];
  assert.equal(upstream.headers.get("accept-encoding"), "identity");
  assert.equal(upstream.headers.get("cf-connecting-ip"), "203.0.113.20");
  assert.equal(upstream.headers.get("x-forwarded-for"), null);
  assert.equal(upstream.headers.get("origin"), null);
  assert.equal(upstream.headers.get("x-medias-forwarded-origin"), `http://127.0.0.1:${proxy.port}`);
  assert.equal(upstream.headers.get("x-medias-fetch-mode"), "navigate");
});

test("proxy includes external S3 upload and playback origins in its CSP", async (t) => {
  const runtime = {
    api: { fetch: async () => new Response(null, { status: 404 }) },
    app: {
      fetch: async () =>
        new Response("<html>s3 mode</html>", { headers: { "content-type": "text/html" } }),
    },
    storage: { fetch: async () => new Response(null, { status: 404 }) },
  };
  const proxy = await startProxy(runtime, {
    objectStorage: {
      objectStorageProvider: "s3",
      s3Bucket: "medias-media",
      s3Endpoint: "https://objects.example.com",
      s3ForcePathStyle: "false",
    },
  });
  t.after(proxy.close);

  const response = await rawRequest(proxy.port);
  const policy = response.headers["content-security-policy"];
  assert.match(policy, /connect-src [^;]*https:\/\/objects\.example\.com/);
  assert.match(policy, /connect-src [^;]*https:\/\/medias-media\.objects\.example\.com/);
  assert.match(policy, /media-src [^;]*https:\/\/objects\.example\.com/);
  assert.match(policy, /media-src [^;]*https:\/\/medias-media\.objects\.example\.com/);
});

test("proxy passes encoded upstream representations through without compressing them again", async (t) => {
  const plain = `<html>${"encoded probe ".repeat(500)}</html>`;
  const encoded = gzipSync(plain);
  const runtime = {
    api: { fetch: async () => new Response(null, { status: 404 }) },
    app: {
      fetch: async () =>
        new Response(encoded, {
          headers: {
            "content-encoding": "gzip",
            "content-type": "text/html; charset=utf-8",
            etag: '"encoded-v1"',
          },
        }),
    },
    storage: { fetch: async () => new Response(null, { status: 404 }) },
  };
  const proxy = await startProxy(runtime);
  t.after(proxy.close);

  const response = await rawRequest(proxy.port, {
    headers: { "accept-encoding": "gzip, br" },
    path: "/encoded",
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers["content-encoding"], "gzip");
  assert.equal(response.headers.etag, '"encoded-v1"');
  assert.deepEqual(response.body, encoded);
  assert.equal(gunzipSync(response.body).toString(), plain);
});

test("proxy maps compressed variant conditional requests through the origin validator", async (t) => {
  const body = `<html>${"conditional probe ".repeat(500)}</html>`;
  const validators = [];
  const runtime = {
    api: { fetch: async () => new Response(null, { status: 404 }) },
    app: {
      fetch: async (upstream) => {
        validators.push(upstream.headers.get("if-none-match"));
        if (upstream.headers.get("if-none-match") === '"html-v1"') {
          return new Response(null, {
            headers: { "content-type": "text/html; charset=utf-8", etag: '"html-v1"' },
            status: 304,
          });
        }
        return new Response(body, {
          headers: { "content-type": "text/html; charset=utf-8", etag: '"html-v1"' },
        });
      },
    },
    storage: { fetch: async () => new Response(null, { status: 404 }) },
  };
  const proxy = await startProxy(runtime);
  t.after(proxy.close);

  const first = await rawRequest(proxy.port, { headers: { "accept-encoding": "gzip" } });
  assert.equal(first.status, 200);
  assert.equal(first.headers.etag, 'W/"html-v1-gzip"');
  const second = await rawRequest(proxy.port, {
    headers: { "accept-encoding": "gzip", "if-none-match": first.headers.etag },
  });
  assert.equal(second.status, 304);
  assert.equal(second.headers.etag, 'W/"html-v1-gzip"');
  assert.equal(second.body.byteLength, 0);
  assert.deepEqual(validators, [null, '"html-v1"']);
});

test("proxy verifies signed media against the original host and forwards range requests", async (t) => {
  const storageRequests = [];
  const runtime = {
    api: { fetch: async () => new Response(null, { status: 404 }) },
    app: { fetch: async () => new Response(null, { status: 404 }) },
    storage: {
      fetch: async (url, init) => {
        storageRequests.push({ headers: new Headers(init?.headers), url: new URL(url) });
        return new Response("media", {
          headers: { "content-type": "video/mp4" },
          status: 206,
        });
      },
    },
  };
  const proxy = await startProxy(runtime, {
    appUrl: "https://dev.medias.meltiply.com",
    r2Credentials: {
      R2_ACCESS_KEY_ID: accessKeyId,
      R2_SECRET_ACCESS_KEY: secretAccessKey,
    },
  });
  t.after(proxy.close);
  const signed = signPresigned({
    host: "dev.medias.meltiply.com",
    method: "GET",
    nowMs: Date.now(),
    origin: "https://dev.medias.meltiply.com",
    pathname: "/selfhost/r2/s3/medias-assets/media/video.mp4",
  });
  const signedTarget = `${signed.pathname}${signed.search}`;

  const correct = await rawRequest(proxy.port, {
    headers: { host: "dev.medias.meltiply.com", range: "bytes=0-99" },
    path: signedTarget,
  });
  assert.equal(correct.status, 206);
  assert.equal(correct.body.toString(), "media");
  assert.equal(storageRequests.length, 1);
  assert.equal(
    storageRequests[0].url.pathname,
    "/cdn-cgi/local/r2/s3/medias-assets/media/video.mp4",
  );
  assert.equal(storageRequests[0].headers.get("host"), "dev.medias.meltiply.com");
  assert.equal(storageRequests[0].headers.get("range"), "bytes=0-99");
  assert.match(storageRequests[0].headers.get("authorization") ?? "", /^AWS4-HMAC-SHA256 /);

  const wrongHost = await rawRequest(proxy.port, {
    headers: { host: "evil.example.com", range: "bytes=0-99" },
    path: signedTarget,
  });
  assert.equal(wrongHost.status, 403);
  assert.equal(storageRequests.length, 1);
});

test("proxy returns JSON client errors for unsupported methods and unknown hosts", async (t) => {
  let upstreamCalls = 0;
  const runtime = {
    api: {
      fetch: async () => {
        upstreamCalls += 1;
        return new Response("{}", { headers: { "content-type": "application/json" } });
      },
    },
    app: {
      fetch: async () => {
        upstreamCalls += 1;
        return new Response("ok");
      },
    },
    storage: { fetch: async () => new Response(null, { status: 404 }) },
  };
  const proxy = await startProxy(runtime);
  t.after(proxy.close);

  const trace = await rawRequest(proxy.port, { method: "TRACE", path: "/api/v1/health" });
  assert.equal(trace.status, 405);
  assert.equal(trace.headers["content-type"], "application/json; charset=utf-8");
  assert.equal(JSON.parse(trace.body).error.code, "method_not_allowed");

  const wrongHost = await rawRequest(proxy.port, {
    headers: { host: "evil.example" },
    path: "/api/v1/health",
  });
  assert.equal(wrongHost.status, 421);
  assert.equal(JSON.parse(wrongHost.body).error.code, "misdirected_request");
  assert.equal(upstreamCalls, 0);
});
