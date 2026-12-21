import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MINIFLARE_R2_S3_PATH_PREFIX,
  SELFHOST_R2_S3_PATH_PREFIX,
  rewriteAndSignR2S3Request,
} from "./r2-s3-proxy.mjs";
import {
  accessKeyId,
  proxySecret,
  secretAccessKey,
  signPresigned,
} from "./r2-s3-signing.test-support.mjs";

test("rewrites valid presigned PUT and GET requests to Miniflare internal path with signed Authorization", () => {
  const nowMs = Date.UTC(2026, 11, 1, 12, 0, 0);
  const url = signPresigned({
    contentType: "video/mp4",
    host: "dev.medias.meltiply.com",
    method: "PUT",
    nowMs,
    origin: "https://dev.medias.meltiply.com",
    pathname: `${SELFHOST_R2_S3_PATH_PREFIX}/medias-assets/staging/video.mp4`,
    query: { partNumber: "1", uploadId: "up-1" },
  });
  const result = rewriteAndSignR2S3Request({
    accessKeyId,
    headers: new Headers({ "content-type": "video/mp4", host: "dev.medias.meltiply.com" }),
    method: "PUT",
    nowMs: nowMs + 10_000,
    proxySecret,
    secretAccessKey,
    url,
  });
  assert.equal(result.ok, true);
  assert.equal(
    result.url.pathname,
    `${MINIFLARE_R2_S3_PATH_PREFIX}/medias-assets/staging/video.mp4`,
  );
  assert.equal(result.url.searchParams.get("partNumber"), "1");
  assert.equal(result.url.searchParams.get("uploadId"), "up-1");
  assert.equal(result.url.searchParams.has("X-Amz-Signature"), false);
  assert.equal(result.headers.get("MF-Proxy-Shared-Secret"), proxySecret);
  assert.match(result.headers.get("authorization") ?? "", /^AWS4-HMAC-SHA256 Credential=/);
});

test("rejects tampered signature, expired presign, and wrong access key", () => {
  const nowMs = Date.UTC(2026, 11, 1, 12, 0, 0);
  const url = signPresigned({
    host: "dev.medias.meltiply.com",
    method: "GET",
    nowMs,
    origin: "https://dev.medias.meltiply.com",
    pathname: `${SELFHOST_R2_S3_PATH_PREFIX}/medias-assets/a/b.mp4`,
  });

  const tampered = new URL(url.href);
  tampered.pathname = `${SELFHOST_R2_S3_PATH_PREFIX}/medias-assets/a/other.mp4`;
  assert.deepEqual(
    rewriteAndSignR2S3Request({
      accessKeyId,
      headers: new Headers({ host: "dev.medias.meltiply.com" }),
      method: "GET",
      nowMs,
      proxySecret,
      secretAccessKey,
      url: tampered,
    }),
    { ok: false, status: 403 },
  );

  assert.deepEqual(
    rewriteAndSignR2S3Request({
      accessKeyId,
      headers: new Headers({ host: "dev.medias.meltiply.com" }),
      method: "GET",
      nowMs: nowMs + 901_000,
      proxySecret,
      secretAccessKey,
      url,
    }),
    { ok: false, status: 403 },
  );

  assert.deepEqual(
    rewriteAndSignR2S3Request({
      accessKeyId: "wrong-access-key",
      headers: new Headers({ host: "dev.medias.meltiply.com" }),
      method: "GET",
      nowMs,
      proxySecret,
      secretAccessKey,
      url,
    }),
    { ok: false, status: 403 },
  );
});

test("rejects a valid presigned URL presented through a different signed host", () => {
  const nowMs = Date.UTC(2026, 11, 1, 12, 0, 0);
  const url = signPresigned({
    host: "dev.medias.meltiply.com",
    method: "GET",
    nowMs,
    origin: "https://dev.medias.meltiply.com",
    pathname: `${SELFHOST_R2_S3_PATH_PREFIX}/medias-assets/a/b.mp4`,
  });

  assert.deepEqual(
    rewriteAndSignR2S3Request({
      accessKeyId,
      headers: new Headers({ host: "evil.example.com" }),
      method: "GET",
      nowMs,
      proxySecret,
      secretAccessKey,
      url,
    }),
    { ok: false, status: 403 },
  );

  const correct = rewriteAndSignR2S3Request({
    accessKeyId,
    headers: new Headers({ host: "dev.medias.meltiply.com", range: "bytes=0-99" }),
    method: "GET",
    nowMs,
    proxySecret,
    secretAccessKey,
    url,
  });
  assert.equal(correct.ok, true);
  assert.equal(correct.headers.get("range"), "bytes=0-99");
});

test("allows OPTIONS preflight without SigV4 credentials", () => {
  const result = rewriteAndSignR2S3Request({
    accessKeyId,
    headers: new Headers({ host: "dev.medias.meltiply.com" }),
    method: "OPTIONS",
    proxySecret,
    secretAccessKey,
    url: new URL(`https://dev.medias.meltiply.com${SELFHOST_R2_S3_PATH_PREFIX}/medias-assets/k`),
  });
  assert.equal(result.ok, true);
  assert.equal(result.url.pathname, `${MINIFLARE_R2_S3_PATH_PREFIX}/medias-assets/k`);
  assert.equal(result.headers.get("MF-Proxy-Shared-Secret"), proxySecret);
});

test("supports loopback object-storage origin and preserves conditional write headers", () => {
  const nowMs = Date.UTC(2026, 11, 1, 12, 0, 0);
  const url = signPresigned({
    contentType: "video/mp4",
    host: "127.0.0.1:8080",
    method: "PUT",
    nowMs,
    origin: "http://127.0.0.1:8080",
    pathname: `${SELFHOST_R2_S3_PATH_PREFIX}/medias-assets/rendition.mp4`,
  });
  const result = rewriteAndSignR2S3Request({
    accessKeyId,
    headers: new Headers({
      "content-type": "video/mp4",
      host: "127.0.0.1:8080",
      "if-none-match": "*",
    }),
    method: "PUT",
    nowMs,
    proxySecret,
    secretAccessKey,
    url,
  });
  assert.equal(result.ok, true);
  assert.equal(result.url.origin, "http://127.0.0.1:8080");
  assert.equal(result.headers.get("if-none-match"), "*");
});
