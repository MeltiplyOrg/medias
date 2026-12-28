import type { ActivityLogInput, ActivityLogWriter } from "@medias/observability";
import { parseTraceparent } from "@medias/observability";
import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { ResolvedActor } from "../src/actor-resolution";
import {
  apiActionName,
  apiActivityLogMiddleware,
  maskClientIp,
  recordApiActivityEvent,
  setApiActivityLogContext,
  shouldRecordApiRequest,
} from "../src/activity-logs";
import { apiBindings, type ApiWorkerEnvironment } from "../src/bindings";
import { honoPath } from "../src/contract/register";
import { errorResponse, jsonResponse } from "../src/responses";
import { fakeEnv } from "../test-support/fakes";

const organizationId = "00000000-0000-4000-8000-000000000001";
const brandProfileId = "00000000-0000-4000-8000-000000000111";
const postId = "00000000-0000-4000-8000-000000000501";
const accountId = "00000000-0000-4000-8000-000000000401";
const assetId = "00000000-0000-4000-8000-000000000301";
const distributionId = "00000000-0000-4000-8000-000000000601";
const apiKeyId = "00000000-0000-4000-8000-000000000901";
const inboundTrace = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
const requestId = "request-activity-01";

const baseActor: ResolvedActor = {
  authUserId: "auth_alpha",
  claims: {
    organizationId,
    organizationRole: "admin",
    subject: "auth_alpha",
    userId: "00000000-0000-4000-8000-000000000011",
  },
  displayName: "Alpha Admin",
  email: "alpha@example.test",
  isInstallationOwner: false,
  role: "admin",
  userId: "00000000-0000-4000-8000-000000000011",
  workspace: { id: organizationId, name: "Alpha", slug: "alpha" },
};

const apiKeyActor: ResolvedActor = {
  ...baseActor,
  apiKey: { id: apiKeyId, permissions: [] },
};

const env = fakeEnv({ ENVIRONMENT: "test", VERSION: "test" });

function captureWriter(options: { fail?: boolean } = {}) {
  const batches: ActivityLogInput[][] = [];
  const writer: ActivityLogWriter = {
    async writeBatch(entries) {
      batches.push(entries.map((entry) => structuredClone(entry)));
      if (options.fail) throw new Error("simulated activity log write failure");
    },
  };
  return { batches, entries: () => batches.flat(), writer };
}

function buildApp(writer: ActivityLogWriter, actor: ResolvedActor = baseActor) {
  const app = new Hono<ApiWorkerEnvironment>();
  app.use("*", async (c, next) => {
    const incoming = parseTraceparent(c.req.header("traceparent"));
    const id = c.req.header("X-Request-ID") ?? requestId;
    c.set("requestId", id);
    c.set("traceId", incoming?.traceId ?? id);
    c.set("traceparent", c.req.header("traceparent"));
    c.set("actor", actor);
    c.set("bindings", apiBindings(env));
    await next();
  });
  app.use("/api/v1/*", apiActivityLogMiddleware({ writerFor: () => writer }));
  return app;
}

function fetchApp(app: Hono<ApiWorkerEnvironment>, path: string, init?: RequestInit) {
  return app.fetch(new Request(`http://example.test${path}`, init), env);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("smart ingestion policy", () => {
  const base = {
    durationMs: 10,
    method: "GET",
    path: "/api/v1/posts",
    source: "web" as const,
    status: 200,
  };

  it("never records health, readiness, provider media, log reads, or OPTIONS", () => {
    for (const path of [
      "/api/v1/health",
      "/api/v1/health/",
      "/api/v1/health/check",
      "/api/v1/ready",
      "/api/v1/ready/",
      "/api/v1/ready/check",
      "/api/v1/provider-media/a/b/c",
      "/api/v1/logs",
      "/api/v1/logs/export",
    ]) {
      expect(shouldRecordApiRequest({ ...base, path }), path).toBe(false);
    }
    expect(
      shouldRecordApiRequest({ ...base, method: "OPTIONS", path: "/api/v1/posts", status: 204 }),
    ).toBe(false);
  });

  it("skips fast web GET/HEAD but records slow GETs, API-key reads, mutations, and errors", () => {
    expect(shouldRecordApiRequest(base)).toBe(false);
    expect(shouldRecordApiRequest({ ...base, method: "HEAD" })).toBe(false);
    expect(shouldRecordApiRequest({ ...base, durationMs: 500 })).toBe(true);
    expect(shouldRecordApiRequest({ ...base, source: "api_key" })).toBe(true);
    expect(shouldRecordApiRequest({ ...base, method: "POST", status: 201 })).toBe(true);
    expect(shouldRecordApiRequest({ ...base, status: 404 })).toBe(true);
    expect(shouldRecordApiRequest({ ...base, method: "HEAD", status: 500 })).toBe(true);
  });

  it("names actions semantically across routes", () => {
    expect(apiActionName("POST", "/api/v1/posts")).toBe("posts.create");
    expect(apiActionName("POST", "/api/v1/distributions/:distributionId/retry")).toBe(
      "distributions.retry",
    );
    expect(apiActionName("POST", "/api/v1/platforms/:platform/connect")).toBe("platforms.connect");
    expect(apiActionName("POST", "/api/v1/asset-upload-sessions/:sessionId/complete")).toBe(
      "assets.upload_complete",
    );
    expect(apiActionName("PATCH", "/api/v1/posts/:postId")).toBe("posts.update");
    expect(apiActionName("GET", "/api/v1/queues/:queueId/posts")).toBe("queues.posts");
  });

  it("masks client IP addresses", () => {
    expect(maskClientIp("203.0.113.45")).toBe("203.0.113.0");
    expect(maskClientIp("203.0.113.45, 10.0.0.1")).toBe("203.0.113.0");
    expect(maskClientIp("2001:db8:abcd:12::1")).toBe("2001:db8:abcd::");
    expect(maskClientIp("2001:db8::dead:beef")).toBe("2001:db8:0::");
    expect(maskClientIp("2001:db8::1")).toBe("2001:db8:0::");
    expect(maskClientIp("2001:db8::")).toBe("2001:db8:0::");
    expect(maskClientIp("::1")).toBe("0:0:0::");
    expect(maskClientIp("::")).toBe("0:0:0::");
    expect(maskClientIp("2001:0DB8:0:0:0:0:0:1")).toBe("2001:db8:0::");
    for (const malformed of [
      "2001:db8:::1",
      "2001:db8::1::2",
      "1:2:3:4:5:6:7",
      "1:2:3:4:5:6:7:8:9",
      "12345::1",
      "::ffff:192.0.2.1",
      "::g",
      "not-an-ip",
    ]) {
      expect(maskClientIp(malformed), malformed).toBeNull();
    }
    expect(maskClientIp("999.1.1.1")).toBeNull();
    expect(maskClientIp(undefined)).toBeNull();
  });
});

describe("API activity log middleware", () => {
  it("skips never-log paths, OPTIONS, and fast web GET/HEAD", async () => {
    const captured = captureWriter();
    const app = buildApp(captured.writer);
    app.get("/api/v1/health", (c) => jsonResponse({ status: "ok" }, 200, c.get("requestId")));
    app.get("/api/v1/ready", (c) => jsonResponse({ status: "ready" }, 200, c.get("requestId")));
    app.get("/api/v1/provider-media/*", (_c) => new Response("media", { status: 200 }));
    app.get("/api/v1/logs", (c) => jsonResponse({ events: [] }, 200, c.get("requestId")));
    app.get("/api/v1/logs/export", (c) => jsonResponse({ events: [] }, 200, c.get("requestId")));
    app.on("OPTIONS", "/api/v1/posts", (_c) => new Response(null, { status: 204 }));
    app.on("HEAD", "/api/v1/posts", (_c) => new Response(null, { status: 200 }));
    app.get("/api/v1/posts", (c) => jsonResponse({ posts: [] }, 200, c.get("requestId")));

    for (const [path, method] of [
      ["/api/v1/health", "GET"],
      ["/api/v1/ready", "GET"],
      ["/api/v1/provider-media/a/b/c", "GET"],
      ["/api/v1/logs", "GET"],
      ["/api/v1/logs/export", "GET"],
      ["/api/v1/posts", "OPTIONS"],
      ["/api/v1/posts", "HEAD"],
      ["/api/v1/posts", "GET"],
    ] as const) {
      const response = await fetchApp(app, path, {
        headers: { Authorization: "Bearer session-token" },
        method,
      });
      expect(response.status, `${method} ${path}`).toBeLessThan(400);
    }
    expect(captured.batches).toEqual([]);
  });

  it("skips trailing-slash and subpath health/ready probes even for API-key requests", async () => {
    const captured = captureWriter();
    const app = buildApp(captured.writer, apiKeyActor);
    for (const path of [
      "/api/v1/health/",
      "/api/v1/health/check",
      "/api/v1/ready/",
      "/api/v1/ready/check",
    ]) {
      const response = await fetchApp(app, path, {
        headers: { Authorization: "Bearer mlt_key_fake.secret" },
      });
      expect(response.status, path).toBe(404);
    }
    expect(captured.batches).toEqual([]);
  });

  it("records API-key reads with route parameter IDs from matched Hono paths", async () => {
    const captured = captureWriter();
    const app = buildApp(captured.writer, apiKeyActor);
    app.get(honoPath("/posts/{post_id}"), (c) => jsonResponse({}, 200, c.get("requestId")));
    app.get(honoPath("/assets/{asset_id}/download-url"), (c) =>
      jsonResponse({}, 200, c.get("requestId")),
    );
    app.get(honoPath("/brand-profiles/{profile_id}"), (c) =>
      jsonResponse({}, 200, c.get("requestId")),
    );
    app.get(honoPath("/platforms/{account_id}/publishing-requirements"), (c) =>
      jsonResponse({}, 200, c.get("requestId")),
    );
    app.get(honoPath("/distributions/{distribution_id}/broadcast"), (c) =>
      jsonResponse({}, 200, c.get("requestId")),
    );
    app.get(honoPath("/queues/{queue_id}/posts/{post_id}"), (c) =>
      jsonResponse({}, 200, c.get("requestId")),
    );
    app.post(honoPath("/platforms/{platform}/connect"), (c) =>
      jsonResponse({}, 200, c.get("requestId")),
    );

    const cases = [
      { action: "posts.get", path: `/api/v1/posts/${postId}`, ids: { postId } },
      {
        action: "assets.download_url",
        path: `/api/v1/assets/${assetId}/download-url`,
        ids: { assetId },
      },
      {
        action: "brand_profiles.get",
        path: `/api/v1/brand-profiles/${brandProfileId}`,
        ids: { brandProfileId },
      },
      {
        action: "platforms.publishing_requirements",
        path: `/api/v1/platforms/${accountId}/publishing-requirements`,
        ids: { platformAccountId: accountId },
      },
      {
        action: "distributions.broadcast",
        path: `/api/v1/distributions/${distributionId}/broadcast`,
        ids: { distributionId },
      },
      {
        action: "queues.posts",
        path: `/api/v1/queues/00000000-0000-4000-8000-000000000701/posts/${postId}`,
        ids: { postId },
      },
    ] as const;
    for (const testCase of cases) {
      const response = await fetchApp(app, testCase.path, {
        headers: { Authorization: "Bearer mlt_key_fake.secret" },
      });
      expect(response.status, testCase.path).toBe(200);
      const entry = captured.entries().find((candidate) => candidate.action === testCase.action);
      expect(entry, testCase.path).toMatchObject(testCase.ids);
    }
    const connectResponse = await fetchApp(app, "/api/v1/platforms/youtube/connect", {
      headers: { Authorization: "Bearer mlt_key_fake.secret" },
      method: "POST",
    });
    expect(connectResponse.status).toBe(200);
    expect(
      captured.entries().find((candidate) => candidate.action === "platforms.connect"),
    ).toMatchObject({ platform: "youtube" });
  });

  it("records a slow web GET with safe context and no secrets", async () => {
    vi.useFakeTimers();
    const captured = captureWriter();
    const app = buildApp(captured.writer);
    app.get("/api/v1/posts", async (c) => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 600);
      });
      return jsonResponse({ posts: [] }, 200, c.get("requestId"));
    });

    const pending = fetchApp(
      app,
      "/api/v1/posts?status=active&limit=5&search=private+search&access_token=leakme",
      {
        headers: {
          Authorization: "Bearer secret-token-value",
          "CF-Connecting-IP": "203.0.113.45",
          Cookie: "session=cookie-secret",
          "User-Agent": "Mozilla/5.0 Activity Test",
          "X-Brand-Profile-ID": brandProfileId,
          "X-Request-ID": requestId,
          traceparent: inboundTrace,
        },
      },
    );
    await vi.advanceTimersByTimeAsync(700);
    const response = await pending;
    vi.useRealTimers();

    expect(response.status).toBe(200);
    expect(captured.entries()).toHaveLength(1);
    const entry = captured.entries()[0];
    expect(entry).toMatchObject({
      orgId: organizationId,
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      requestId,
      parentSpanId: "00f067aa0ba902b7",
      category: "api_request",
      action: "posts.list",
      status: "succeeded",
      source: "web",
      service: "api",
      httpMethod: "GET",
      httpStatus: 200,
      route: "/api/v1/posts",
      brandProfileId,
      actorUserId: "00000000-0000-4000-8000-000000000011",
    });
    expect(entry?.durationMs).toBeGreaterThanOrEqual(500);
    expect(entry?.spanId).toMatch(/^[\da-f]{16}$/);
    expect(entry?.details).toMatchObject({
      client_ip: "203.0.113.0",
      query_filters: { limit: "5", status: "active" },
      query_keys: ["limit", "search", "status"],
      user_agent: "Mozilla/5.0 Activity Test",
    });
    const serialized = JSON.stringify(captured.entries());
    expect(serialized).not.toContain("secret-token-value");
    expect(serialized).not.toContain("cookie-secret");
    expect(serialized).not.toContain("leakme");
    expect(serialized).not.toContain("private search");
  });

  it("records fast API-key reads with source and api_key_id", async () => {
    const captured = captureWriter();
    const app = buildApp(captured.writer, apiKeyActor);
    app.get("/api/v1/posts", (c) => jsonResponse({ posts: [] }, 200, c.get("requestId")));

    const response = await fetchApp(app, "/api/v1/posts", {
      headers: { Authorization: "Bearer mlt_key_fake.secret" },
    });

    expect(response.status).toBe(200);
    expect(captured.entries()).toHaveLength(1);
    expect(captured.entries()[0]).toMatchObject({
      action: "posts.list",
      apiKeyId,
      source: "api_key",
      status: "succeeded",
    });
  });

  it("batches api_request and channel events with linked spans and populated IDs", async () => {
    const captured = captureWriter();
    const app = buildApp(captured.writer);
    app.post("/api/v1/posts", (c) => {
      setApiActivityLogContext(c, { brandProfileId, postId });
      recordApiActivityEvent(c, {
        action: "channel.connect",
        category: "channel",
        platform: "youtube",
        platformAccountId: accountId,
        status: "succeeded",
      });
      return jsonResponse({ id: postId }, 201, c.get("requestId"));
    });

    const response = await fetchApp(app, "/api/v1/posts", {
      body: JSON.stringify({ secret: "body-secret" }),
      headers: {
        Authorization: "Bearer session-token",
        "Content-Type": "application/json",
        "X-Request-ID": requestId,
        traceparent: inboundTrace,
      },
      method: "POST",
    });

    expect(response.status).toBe(201);
    expect(captured.batches).toHaveLength(1);
    expect(captured.entries()).toHaveLength(2);
    const request = captured.entries().find((entry) => entry.category === "api_request");
    const channel = captured.entries().find((entry) => entry.category === "channel");
    expect(request).toMatchObject({
      action: "posts.create",
      httpMethod: "POST",
      httpStatus: 201,
      brandProfileId,
      postId,
      status: "succeeded",
    });
    expect(channel).toMatchObject({
      action: "channel.connect",
      category: "channel",
      brandProfileId,
      platform: "youtube",
      platformAccountId: accountId,
      status: "succeeded",
    });
    expect(channel?.traceId).toBe(request?.traceId);
    expect(channel?.requestId).toBe(request?.requestId);
    expect(channel?.parentSpanId).toBe(request?.spanId);
    expect(JSON.stringify(captured.entries())).not.toContain("body-secret");
  });

  it("captures sanitized error envelopes and leaves the response untouched when writing throws", async () => {
    const captured = captureWriter({ fail: true });
    const app = buildApp(captured.writer);
    app.get("/api/v1/posts/:postId", (c) =>
      errorResponse(
        c.get("requestId"),
        404,
        "not_found",
        "missing access_token=super-secret-value",
      ),
    );

    const response = await fetchApp(app, `/api/v1/posts/${postId}`, {
      headers: { Authorization: "Bearer session-token", "X-Request-ID": requestId },
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "not_found", message: "missing access_token=super-secret-value" },
    });
    expect(captured.entries()).toHaveLength(1);
    const entry = captured.entries()[0];
    expect(entry).toMatchObject({
      action: "posts.get",
      category: "api_request",
      errorCode: "not_found",
      httpMethod: "GET",
      httpStatus: 404,
      status: "failed",
    });
    expect(entry?.errorMessage).not.toContain("super-secret-value");
    expect(entry?.postId).toBeNull();
  });
});
