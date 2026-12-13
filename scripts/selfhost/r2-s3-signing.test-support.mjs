import { createHash, createHmac } from "node:crypto";

export const accessKeyId = "meltiply-dummy-secret-not-real-key1";
export const secretAccessKey = "meltiply-dummy-secret-not-real-secret-key-1234";
export const proxySecret = "proxy-secret-value";

function encode(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function signPresigned({ method, origin, pathname, query = {}, host, nowMs, contentType }) {
  const iso = new Date(nowMs).toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = iso.slice(0, 8);
  const scope = `${date}/auto/s3/aws4_request`;
  const headers = new Map([["host", host]]);
  if (contentType) headers.set("content-type", contentType);
  const sortedHeaders = [...headers].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const signedHeaders = sortedHeaders.map(([k]) => k).join(";");
  const canonicalHeaders = sortedHeaders.map(([k, v]) => `${k}:${v}\n`).join("");
  const params = new Map([
    ...Object.entries(query),
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${accessKeyId}/${scope}`],
    ["X-Amz-Date", iso],
    ["X-Amz-Expires", "900"],
    ["X-Amz-SignedHeaders", signedHeaders],
  ]);
  const canonicalQuery = (entries) =>
    entries
      .map(([k, v]) => [encode(k), encode(v)])
      .sort(([ak, av], [bk, bv]) => (ak < bk ? -1 : ak > bk ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
      .map(([k, v]) => `${k}=${v}`)
      .join("&");
  const canonicalRequest = [
    method,
    pathname,
    canonicalQuery([...params]),
    canonicalHeaders,
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    iso,
    scope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const dateKey = createHmac("sha256", `AWS4${secretAccessKey}`).update(date).digest();
  const regionKey = createHmac("sha256", dateKey).update("auto").digest();
  const serviceKey = createHmac("sha256", regionKey).update("s3").digest();
  const signingKey = createHmac("sha256", serviceKey).update("aws4_request").digest();
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  params.set("X-Amz-Signature", signature);
  return new URL(`${origin}${pathname}?${canonicalQuery([...params])}`);
}
