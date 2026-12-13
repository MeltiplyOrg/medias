import { isIP } from "node:net";
import { createBrotliCompress, createGzip, constants as zlibConstants } from "node:zlib";

export const forwardedOriginHeader = "x-meltiply-forwarded-origin";
export const forwardedFetchModeHeader = "x-meltiply-fetch-mode";
export const operatorReadinessHeader = "x-meltiply-operator-readiness";

const blockedForwardedHeaders = new Set([
  "host",
  "connection",
  "transfer-encoding",
  "forwarded",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "cf-connecting-ip",
  "accept-encoding",
  "origin",
  forwardedOriginHeader,
  forwardedFetchModeHeader,
  operatorReadinessHeader,
]);

function headerValue(value) {
  if (Array.isArray(value)) return value.join(", ");
  return value ?? undefined;
}

function validIp(value) {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  const unbracketed =
    trimmed.startsWith("[") && trimmed.endsWith("]") ? trimmed.slice(1, -1) : trimmed;
  return isIP(unbracketed) === 0 ? undefined : unbracketed;
}

function rightmostForwardedIp(value) {
  if (value === undefined) return undefined;
  const entries = value.split(",").map((entry) => validIp(entry));
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index]) return entries[index];
  }
  return undefined;
}

export function clientIpForHeaders({ headers, remoteAddress, trustedIngress }) {
  if (trustedIngress === "cloudflare") {
    const connecting = validIp(headerValue(headers["cf-connecting-ip"]));
    if (connecting) return connecting;
  }
  if (trustedIngress === "proxy") {
    const forwarded = rightmostForwardedIp(headerValue(headers["x-forwarded-for"]));
    if (forwarded) return forwarded;
  }
  return validIp(remoteAddress) ?? "unknown";
}

export function proxiedRequestHeaders(incomingHeaders, { remoteAddress, trustedIngress }) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incomingHeaders)) {
    if (value !== undefined && !name.startsWith("mf-") && !blockedForwardedHeaders.has(name)) {
      headers.set(name, headerValue(value) ?? "");
    }
  }
  headers.set("accept-encoding", "identity");
  const fetchMode = headerValue(incomingHeaders["sec-fetch-mode"])?.trim().toLowerCase();
  if (fetchMode && /^[a-z-]+$/.test(fetchMode)) headers.set(forwardedFetchModeHeader, fetchMode);
  const origin = headerValue(incomingHeaders.origin)?.trim();
  if (origin) headers.set(forwardedOriginHeader, origin);
  headers.set(
    "cf-connecting-ip",
    clientIpForHeaders({ headers: incomingHeaders, remoteAddress, trustedIngress }),
  );
  return headers;
}

function parseHostHeader(hostHeader, protocol) {
  if (
    hostHeader === undefined ||
    hostHeader.trim() !== hostHeader ||
    hostHeader.length === 0 ||
    hostHeader.includes("@") ||
    /\s/.test(hostHeader)
  ) {
    return undefined;
  }
  try {
    return new URL(`${protocol}//${hostHeader}`);
  } catch {
    return undefined;
  }
}

export function hostMatchesApplication(hostHeader, appUrl) {
  const application = new URL(appUrl);
  const host = parseHostHeader(hostHeader, application.protocol);
  return (
    host !== undefined && host.hostname === application.hostname && host.port === application.port
  );
}

export function isLoopbackAddress(value) {
  const ip = validIp(value);
  return (
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip === "::ffff:127.0.0.1" ||
    ip?.toLowerCase().startsWith("::ffff:127.") === true
  );
}

export function isLoopbackHostHeader(hostHeader, protocol = "http:") {
  const host = parseHostHeader(hostHeader, protocol);
  const hostname = host?.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname?.endsWith(".localhost") === true
  );
}

export function hostAllowedForApplication({ appUrl, hostHeader, remoteAddress }) {
  const application = new URL(appUrl);
  return (
    hostMatchesApplication(hostHeader, appUrl) ||
    (isLoopbackAddress(remoteAddress) && isLoopbackHostHeader(hostHeader, application.protocol))
  );
}

function hasHeader(headers, name) {
  return Object.keys(headers).some((key) => key.toLowerCase() === name);
}

function setHeaderDefault(headers, name, value) {
  if (!hasHeader(headers, name)) headers[name] = value;
}

export function objectStorageCspOrigins({
  objectStorageProvider,
  s3Bucket,
  s3Endpoint,
  s3ForcePathStyle,
} = {}) {
  if (objectStorageProvider !== "s3" || !s3Bucket || !s3Endpoint) return [];
  const endpoint = new URL(s3Endpoint);
  const origins = [endpoint.origin];
  if (s3ForcePathStyle?.trim().toLowerCase() === "false") {
    origins.push(`${endpoint.protocol}//${s3Bucket}.${endpoint.host}`);
  }
  return origins;
}

export function applySecurityHeaders(headers, appUrl, { objectStorage, signedMedia = false } = {}) {
  const storageOrigins = objectStorageCspOrigins(objectStorage);
  const storageSource = storageOrigins.length ? ` ${storageOrigins.join(" ")}` : "";
  setHeaderDefault(
    headers,
    "content-security-policy",
    `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob:${storageSource}; connect-src 'self' blob:${storageSource}; worker-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`,
  );
  setHeaderDefault(
    headers,
    "permissions-policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  );
  setHeaderDefault(headers, "referrer-policy", "strict-origin-when-cross-origin");
  setHeaderDefault(headers, "x-content-type-options", "nosniff");
  if (new URL(appUrl).protocol === "https:") {
    setHeaderDefault(headers, "strict-transport-security", "max-age=31536000; includeSubDomains");
  }
  if (signedMedia) {
    if (headers["access-control-allow-origin"]?.trim() === "*") {
      delete headers["access-control-allow-origin"];
    }
    setHeaderDefault(headers, "cache-control", "private, no-cache");
  }
}

function encodingWeight(value, encoding) {
  let explicit;
  let wildcard;
  for (const part of value.split(",")) {
    const [rawName, ...parameters] = part.trim().split(";");
    const name = rawName.trim().toLowerCase();
    if (name !== encoding && name !== "*") continue;
    let weight = 1;
    for (const parameter of parameters) {
      const [key, rawWeight] = parameter.trim().split("=", 2);
      if (key.trim().toLowerCase() === "q") weight = Number(rawWeight);
    }
    if (!Number.isFinite(weight)) continue;
    if (name === encoding && explicit === undefined) explicit = weight;
    if (name === "*" && wildcard === undefined) wildcard = weight;
  }
  return explicit ?? wildcard ?? 0;
}

function negotiateContentEncoding(acceptEncoding) {
  if (!acceptEncoding) return undefined;
  const br = encodingWeight(acceptEncoding, "br");
  const gzip = encodingWeight(acceptEncoding, "gzip");
  if (br >= gzip && br > 0) return "br";
  return gzip > 0 ? "gzip" : undefined;
}

export function compressibleContentType(value) {
  const type = value?.split(";", 1)[0]?.trim().toLowerCase();
  return (
    type !== undefined &&
    (type.startsWith("text/") ||
      type === "application/json" ||
      type === "application/javascript" ||
      type === "application/ecmascript" ||
      type === "application/xml" ||
      type === "application/xhtml+xml" ||
      type === "image/svg+xml" ||
      type.endsWith("+json") ||
      type.endsWith("+xml"))
  );
}

function varyWithAcceptEncoding(value) {
  const entries =
    value
      ?.split(",")
      .map((entry) => entry.trim())
      .filter(Boolean) ?? [];
  if (!entries.some((entry) => entry.toLowerCase() === "accept-encoding")) {
    entries.push("Accept-Encoding");
  }
  return entries.join(", ");
}

function variantEtag(value, encoding) {
  const etag = value.trim();
  if (etag === "*" || etag.includes(",")) return undefined;
  const weak = etag.startsWith("W/");
  const quoted = weak ? etag.slice(2) : etag;
  if (!/^"[^"]*"$/.test(quoted)) return undefined;
  const tag = quoted.slice(1, -1);
  return `W/"${tag}-${encoding}"`;
}

function originEtag(value, encoding) {
  const etag = value.trim();
  const suffix = `-${encoding}"`;
  if (!etag.startsWith('W/"') || !etag.endsWith(suffix)) return undefined;
  return `"${etag.slice(3, -suffix.length)}"`;
}

export function compressionTransform(encoding) {
  if (encoding === "br") {
    return createBrotliCompress({
      params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 },
    });
  }
  return encoding === "gzip" ? createGzip() : undefined;
}

export function rewriteVariantConditionalHeaders(headers, acceptEncoding) {
  const encoding = negotiateContentEncoding(acceptEncoding);
  if (!encoding) return;
  for (const name of ["if-none-match", "if-range"]) {
    const value = headers.get(name);
    if (!value) continue;
    const rewritten = value
      .split(",")
      .map((part) => originEtag(part, encoding) ?? part.trim())
      .join(", ");
    headers.set(name, rewritten);
  }
}

export function prepareCompressedResponseHeaders(headers, { acceptEncoding, status }) {
  const encoding = negotiateContentEncoding(acceptEncoding);
  if (status === 304) {
    headers.vary = varyWithAcceptEncoding(headers.vary);
    if (encoding && headers.etag) {
      const variant = variantEtag(headers.etag, encoding);
      if (variant) headers.etag = variant;
    }
    return undefined;
  }
  if (
    status === 204 ||
    status === 206 ||
    headers["content-encoding"] ||
    headers["content-range"] ||
    !compressibleContentType(headers["content-type"])
  ) {
    return undefined;
  }
  const length = Number(headers["content-length"]);
  if (Number.isFinite(length) && length >= 0 && length < 512) return undefined;
  headers.vary = varyWithAcceptEncoding(headers.vary);
  if (!encoding) return undefined;
  headers["content-encoding"] = encoding;
  delete headers["content-length"];
  if (headers.etag) {
    const variant = variantEtag(headers.etag, encoding);
    if (variant) headers.etag = variant;
    else delete headers.etag;
  }
  return encoding;
}
