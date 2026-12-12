import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";

import {
  applySecurityHeaders,
  compressionTransform,
  hostAllowedForApplication,
  isLoopbackAddress,
  isLoopbackHostHeader,
  prepareCompressedResponseHeaders,
  proxiedRequestHeaders,
  rewriteVariantConditionalHeaders,
} from "./ingress.mjs";
import { SELFHOST_R2_S3_PATH_PREFIX, rewriteAndSignR2S3Request } from "./r2-s3-proxy.mjs";

const supportedMethods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

function rejection(status, code, message, headers = {}) {
  return { code, headers, message, ok: false, status };
}

function proxyError(outgoing, appUrl, failure, security) {
  const requestId = randomUUID();
  const responseHeaders = {
    "content-type": "application/json; charset=utf-8",
    "x-request-id": requestId,
    ...failure.headers,
  };
  applySecurityHeaders(responseHeaders, appUrl, security);
  outgoing.writeHead(failure.status, responseHeaders).end(
    JSON.stringify({
      error: {
        code: failure.code,
        details: [],
        issues: [],
        message: failure.message,
        request_id: requestId,
        retryable: failure.status >= 500,
      },
    }),
  );
}

function headerText(value) {
  return Array.isArray(value) ? value.join(", ") : (value ?? "");
}

function parseTarget(target, origin) {
  try {
    return new URL(target ?? "/", origin);
  } catch {
    return undefined;
  }
}

function hostRejected({ appUrl, incomingHost, isR2S3Path, remoteAddress }) {
  const loopbackSignedMedia = isLoopbackHostHeader(incomingHost, new URL(appUrl).protocol);
  return (
    (!isR2S3Path || loopbackSignedMedia) &&
    !hostAllowedForApplication({ appUrl, hostHeader: incomingHost, remoteAddress })
  );
}

function loopbackR2Target({ incoming, incomingHost, isLoopbackClient }) {
  return (
    isLoopbackClient &&
    incomingHost === "127.0.0.1:8080" &&
    (incoming.url ?? "").startsWith(`${SELFHOST_R2_S3_PATH_PREFIX}/`)
  );
}

function routeRejection(url, r2Credentials) {
  if (url.pathname.startsWith("/cdn-cgi/")) {
    return rejection(404, "not_found", "The route was not found.");
  }
  if (url.pathname.startsWith(`${SELFHOST_R2_S3_PATH_PREFIX}/`) && !r2Credentials) {
    return rejection(404, "not_found", "The route was not found.");
  }
  return undefined;
}

function prepareProxyRequest(incoming, { appUrl, r2Credentials, trustedIngress }) {
  const appOrigin = new URL(appUrl).origin;
  const incomingHost = headerText(incoming.headers.host);
  const remoteAddress = incoming.socket.remoteAddress ?? "";
  const method = incoming.method ?? "GET";
  if (!supportedMethods.has(method)) {
    return rejection(405, "method_not_allowed", "The method is not allowed.", {
      allow: [...supportedMethods].join(", "),
    });
  }
  const initialUrl = parseTarget(incoming.url, appOrigin);
  if (!initialUrl) return rejection(400, "invalid_request", "The request target is invalid.");
  const isR2S3Path = initialUrl.pathname.startsWith(`${SELFHOST_R2_S3_PATH_PREFIX}/`);
  if (hostRejected({ appUrl, incomingHost, isR2S3Path, remoteAddress })) {
    return rejection(421, "misdirected_request", "The request host is not recognized.");
  }
  const isLoopbackClient = isLoopbackAddress(remoteAddress);
  const useLoopbackTarget = loopbackR2Target({ incoming, incomingHost, isLoopbackClient });
  const origin = useLoopbackTarget ? "http://127.0.0.1:8080" : appOrigin;
  const url = new URL(incoming.url ?? "/", origin);
  if (url.origin !== origin) {
    return rejection(400, "invalid_request", "The request target is invalid.");
  }
  const invalidRoute = routeRejection(url, r2Credentials);
  if (invalidRoute) return invalidRoute;
  const headers = proxiedRequestHeaders(incoming.headers, { remoteAddress, trustedIngress });
  rewriteVariantConditionalHeaders(headers, incoming.headers["accept-encoding"]);
  headers.set("host", url.host);
  return {
    headers,
    incomingHost,
    isR2S3Request: url.pathname.startsWith(`${SELFHOST_R2_S3_PATH_PREFIX}/`),
    method,
    ok: true,
    url,
  };
}

function signedR2Request(prepared, { proxySecret, r2Credentials }) {
  if (!prepared.isR2S3Request) return { ok: true };
  const verificationHeaders = new Headers(prepared.headers);
  verificationHeaders.set("host", prepared.incomingHost);
  return rewriteAndSignR2S3Request({
    accessKeyId: r2Credentials.R2_ACCESS_KEY_ID,
    headers: verificationHeaders,
    method: prepared.method,
    proxySecret,
    secretAccessKey: r2Credentials.R2_SECRET_ACCESS_KEY,
    url: prepared.url,
  });
}

function writeSignedRejection(outgoing, appUrl, rewritten, security) {
  const headers = { "content-type": "application/xml" };
  applySecurityHeaders(headers, appUrl, { ...security, signedMedia: true });
  if (rewritten.status === 403) {
    outgoing
      .writeHead(403, headers)
      .end("<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>");
  } else {
    outgoing.writeHead(rewritten.status, headers).end();
  }
}

function upstreamRequestInit(incoming, method, headers, controller) {
  const init = {
    headers,
    method,
    redirect: "manual",
    signal: controller.signal,
  };
  if (method !== "GET" && method !== "HEAD") {
    init.body = Readable.toWeb(incoming);
    init.duplex = "half";
  }
  return init;
}

function fetchUpstream({ init, rewrittenR2Request, runtime, url }) {
  if (rewrittenR2Request) return runtime.storage.fetch(rewrittenR2Request.url.href, init);
  const upstream = url.pathname.startsWith("/operator/") ? runtime.api : runtime.app;
  return upstream.fetch(new Request(url, init));
}

function copyResponseHeaders(response, { appUrl, isR2S3Request, method, security, url }) {
  const responseHeaders = Object.fromEntries(response.headers);
  const cookies = response.headers.getSetCookie();
  if (cookies.length) responseHeaders["set-cookie"] = cookies;
  if (response.ok && method === "GET" && isR2S3Request) {
    for (const [parameter, name] of [
      ["response-content-type", "content-type"],
      ["response-content-disposition", "content-disposition"],
    ]) {
      const value = url.searchParams.get(parameter);
      if (value !== null) responseHeaders[name] = value;
    }
  }
  applySecurityHeaders(responseHeaders, appUrl, {
    ...security,
    signedMedia: isR2S3Request,
  });
  return responseHeaders;
}

async function pipeResponseBody({ encoding, method, outgoing, response }) {
  if (method === "HEAD") {
    await response.body?.cancel().catch(() => undefined);
    outgoing.end();
    return;
  }
  if (!response.body) {
    outgoing.end();
    return;
  }
  const source = Readable.fromWeb(response.body).on("error", () => outgoing.destroy());
  const compression = compressionTransform(encoding);
  if (compression) {
    source
      .pipe(compression)
      .on("error", () => outgoing.destroy())
      .pipe(outgoing);
  } else {
    source.pipe(outgoing);
  }
}

async function writeUpstreamResponse({
  acceptEncoding,
  appUrl,
  incoming,
  isR2S3Request,
  outgoing,
  response,
  security,
  url,
}) {
  const responseHeaders = copyResponseHeaders(response, {
    appUrl,
    isR2S3Request,
    method: incoming.method ?? "GET",
    security,
    url,
  });
  const contentEncoding = prepareCompressedResponseHeaders(responseHeaders, {
    acceptEncoding,
    status: response.status,
  });
  outgoing.writeHead(response.status, responseHeaders);
  await pipeResponseBody({
    encoding: contentEncoding,
    method: incoming.method ?? "GET",
    outgoing,
    response,
  });
}

function abortControllerFor(incoming, outgoing) {
  const controller = new AbortController();
  incoming.on("aborted", () => controller.abort());
  outgoing.on("close", () => {
    if (!outgoing.writableFinished) controller.abort();
  });
  return controller;
}

export function createProxyHandler({ appUrl, objectStorage, proxySecret, r2Credentials, runtime }) {
  const security = { objectStorage };
  return async function proxyRequest(incoming, outgoing, { trustedIngress } = {}) {
    try {
      const prepared = prepareProxyRequest(incoming, { appUrl, r2Credentials, trustedIngress });
      if (!prepared.ok) {
        proxyError(outgoing, appUrl, prepared, security);
        return;
      }
      const signed = signedR2Request(prepared, { proxySecret, r2Credentials });
      if (!signed.ok) {
        writeSignedRejection(outgoing, appUrl, signed, security);
        return;
      }
      const rewrittenR2Request = prepared.isR2S3Request ? signed : undefined;
      const controller = abortControllerFor(incoming, outgoing);
      const upstreamHeaders = rewrittenR2Request?.headers ?? prepared.headers;
      const init = upstreamRequestInit(incoming, prepared.method, upstreamHeaders, controller);
      const response = await fetchUpstream({
        init,
        rewrittenR2Request,
        runtime,
        url: prepared.url,
      });
      await writeUpstreamResponse({
        acceptEncoding: incoming.headers["accept-encoding"],
        appUrl,
        incoming,
        isR2S3Request: prepared.isR2S3Request,
        outgoing,
        response,
        security,
        url: prepared.url,
      });
    } catch {
      if (outgoing.headersSent) outgoing.destroy();
      else {
        proxyError(
          outgoing,
          appUrl,
          rejection(502, "application_unavailable", "The application is unavailable."),
          security,
        );
      }
    }
  };
}
