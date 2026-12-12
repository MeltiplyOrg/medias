import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { brotliDecompressSync, gunzipSync } from "node:zlib";

import {
  applySecurityHeaders,
  clientIpForHeaders,
  compressibleContentType,
  compressionTransform,
  forwardedFetchModeHeader,
  forwardedOriginHeader,
  hostAllowedForApplication,
  hostMatchesApplication,
  objectStorageCspOrigins,
  prepareCompressedResponseHeaders,
  operatorReadinessHeader,
  proxiedRequestHeaders,
  rewriteVariantConditionalHeaders,
} from "./ingress.mjs";

test("untrusted ingress ignores spoofed forwarding headers and uses the socket peer", () => {
  assert.equal(
    clientIpForHeaders({
      headers: {
        "cf-connecting-ip": "203.0.113.10",
        "x-forwarded-for": "198.51.100.20",
      },
      remoteAddress: "192.0.2.30",
    }),
    "192.0.2.30",
  );
});

test("trusted ingress uses Cloudflare's client IP or the rightmost proxy forwarding entry", () => {
  assert.equal(
    clientIpForHeaders({
      headers: { "cf-connecting-ip": "203.0.113.10" },
      remoteAddress: "127.0.0.1",
      trustedIngress: "cloudflare",
    }),
    "203.0.113.10",
  );
  assert.equal(
    clientIpForHeaders({
      headers: { "x-forwarded-for": "198.51.100.20, 203.0.113.10" },
      remoteAddress: "172.18.0.4",
      trustedIngress: "proxy",
    }),
    "203.0.113.10",
  );
});

test("proxy headers strip spoofable forwarding input and carry the resolved client identity", () => {
  const headers = proxiedRequestHeaders(
    {
      "accept-encoding": "br",
      "cf-connecting-ip": "198.51.100.99",
      cookie: "session=value",
      origin: "https://app.example.com",
      "sec-fetch-mode": "navigate",
      "x-forwarded-for": "198.51.100.20, 203.0.113.10",
      [forwardedFetchModeHeader]: "cors",
      [forwardedOriginHeader]: "https://attacker.example",
      [operatorReadinessHeader]: "true",
    },
    { remoteAddress: "172.18.0.4", trustedIngress: "proxy" },
  );
  assert.equal(headers.get("cookie"), "session=value");
  assert.equal(headers.get("cf-connecting-ip"), "203.0.113.10");
  assert.equal(headers.get("x-forwarded-for"), null);
  assert.equal(headers.get("accept-encoding"), "identity");
  assert.equal(headers.get("origin"), null);
  assert.equal(headers.get(forwardedFetchModeHeader), "navigate");
  assert.equal(headers.get(forwardedOriginHeader), "https://app.example.com");
  assert.equal(headers.get(operatorReadinessHeader), null);
});

test("host validation accepts only the application authority or loopback-to-loopback administration", () => {
  assert.equal(hostMatchesApplication("app.example.com", "https://app.example.com"), true);
  assert.equal(hostMatchesApplication("app.example.com:443", "https://app.example.com"), true);
  assert.equal(hostMatchesApplication("evil.example.com", "https://app.example.com"), false);
  assert.equal(
    hostAllowedForApplication({
      appUrl: "https://app.example.com",
      hostHeader: "127.0.0.1:8080",
      remoteAddress: "127.0.0.1",
    }),
    true,
  );
  assert.equal(
    hostAllowedForApplication({
      appUrl: "https://app.example.com",
      hostHeader: "127.0.0.1:8080",
      remoteAddress: "203.0.113.10",
    }),
    false,
  );
});

test("security headers are present on responses and signed media loses wildcard CORS", () => {
  const headers = { "access-control-allow-origin": "*" };
  applySecurityHeaders(headers, "https://app.example.com", { signedMedia: true });
  assert.match(headers["content-security-policy"], /frame-ancestors 'none'/);
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.equal(headers["referrer-policy"], "strict-origin-when-cross-origin");
  assert.equal(headers["strict-transport-security"], "max-age=31536000; includeSubDomains");
  assert.equal(headers["access-control-allow-origin"], undefined);
  assert.equal(headers["cache-control"], "private, no-cache");
});

test("external S3 mode adds endpoint and virtual bucket origins to browser CSP", () => {
  const headers = {};
  applySecurityHeaders(headers, "https://app.example.com", {
    objectStorage: {
      objectStorageProvider: "s3",
      s3Bucket: "meltiply-media",
      s3Endpoint: "https://objects.example.com:9443",
      s3ForcePathStyle: "False",
    },
  });
  const policy = headers["content-security-policy"];
  for (const directive of ["media-src", "connect-src"]) {
    assert.match(policy, new RegExp(`${directive} [^;]*https://objects\\.example\\.com:9443`));
    assert.match(
      policy,
      new RegExp(`${directive} [^;]*https://meltiply-media\\.objects\\.example\\.com:9443`),
    );
  }
  assert.deepEqual(
    objectStorageCspOrigins({
      objectStorageProvider: "s3",
      s3Bucket: "meltiply-media",
      s3Endpoint: "https://objects.example.com",
      s3ForcePathStyle: "true",
    }),
    ["https://objects.example.com"],
  );
  assert.deepEqual(objectStorageCspOrigins({ objectStorageProvider: "r2" }), []);
});

test("compression negotiation handles br and gzip, varies by encoding, and variants weaken etags", () => {
  assert.equal(compressibleContentType("text/html; charset=utf-8"), true);
  assert.equal(compressibleContentType("video/mp4"), false);
  const headers = {
    "content-length": "2048",
    "content-type": "application/javascript",
    etag: '"abc123"',
  };
  const encoding = prepareCompressedResponseHeaders(headers, {
    acceptEncoding: "gzip, br",
    status: 200,
  });
  assert.equal(encoding, "br");
  const gzipPreferred = {
    "content-length": "2048",
    "content-type": "application/javascript",
  };
  assert.equal(
    prepareCompressedResponseHeaders(gzipPreferred, {
      acceptEncoding: "br;q=0.5, gzip;q=1",
      status: 200,
    }),
    "gzip",
  );
  const explicitZero = {
    "content-length": "2048",
    "content-type": "text/html",
  };
  assert.equal(
    prepareCompressedResponseHeaders(explicitZero, {
      acceptEncoding: "gzip;q=0, *;q=1",
      status: 200,
    }),
    "br",
  );
  const identity = {
    "content-length": "2048",
    "content-type": "text/html",
  };
  assert.equal(
    prepareCompressedResponseHeaders(identity, {
      acceptEncoding: "identity",
      status: 200,
    }),
    undefined,
  );
  assert.equal(identity["content-encoding"], undefined);
  assert.equal(identity.vary, "Accept-Encoding");
  assert.equal(headers["content-encoding"], "br");
  assert.equal(headers["content-length"], undefined);
  assert.equal(headers.vary, "Accept-Encoding");
  assert.equal(headers.etag, 'W/"abc123-br"');
});

test("HEAD responses carry the negotiated compressed representation headers", () => {
  const headers = {
    "content-length": "2048",
    "content-type": "text/html",
    etag: '"abc123"',
  };
  prepareCompressedResponseHeaders(headers, {
    acceptEncoding: "gzip",
    status: 200,
  });
  assert.equal(headers["content-encoding"], "gzip");
  assert.equal(headers["content-length"], undefined);
  assert.equal(headers.etag, 'W/"abc123-gzip"');
});

test("compression transforms produce materially smaller decodable gzip and br bodies", async () => {
  const body = "self-host compression probe ".repeat(200);
  for (const [encoding, decode] of [
    ["gzip", gunzipSync],
    ["br", brotliDecompressSync],
  ]) {
    const chunks = [];
    const compression = compressionTransform(encoding);
    if (!compression) throw new Error("expected a compression transform");
    for await (const chunk of Readable.from([body]).pipe(compression)) {
      chunks.push(chunk);
    }
    const compressed = Buffer.concat(chunks);
    assert.ok(compressed.byteLength < Buffer.byteLength(body) * 0.2);
    assert.equal(decode(compressed).toString(), body);
  }
});

test("compressed variant conditional requests are rewritten for the origin validator", () => {
  const headers = new Headers({
    "If-None-Match": 'W/"abc123-br", "other"',
    "If-Range": 'W/"abc123-br"',
  });
  rewriteVariantConditionalHeaders(headers, "gzip, br");
  assert.equal(headers.get("if-none-match"), '"abc123", "other"');
  assert.equal(headers.get("if-range"), '"abc123"');

  const notModified = { etag: '"abc123"' };
  assert.equal(
    prepareCompressedResponseHeaders(notModified, {
      acceptEncoding: "gzip, br",
      status: 304,
    }),
    undefined,
  );
  assert.equal(notModified.etag, 'W/"abc123-br"');
  assert.equal(notModified.vary, "Accept-Encoding");
});

test("compression skips encoded, partial, small, and unsupported responses", () => {
  for (const headers of [
    { "content-encoding": "gzip", "content-type": "text/html" },
    { "content-range": "bytes 0-1/2", "content-type": "text/html" },
    { "content-length": "0", "content-type": "text/html" },
    { "content-length": "100", "content-type": "text/html" },
    { "content-type": "image/png" },
  ]) {
    assert.equal(
      prepareCompressedResponseHeaders(headers, {
        acceptEncoding: "br, gzip",
        status: 200,
      }),
      undefined,
    );
  }
});
