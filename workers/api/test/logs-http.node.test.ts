import { API_KEY_PERMISSIONS, can, type WorkspaceRole } from "@medias/domain";
import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import type { ResolvedActor } from "../src/actor-types";
import { apiKeyAllowed, apiKeyScope } from "../src/api-key-scopes";
import { createApiApp } from "../src/app";
import { canReadAudit } from "../src/authorization";
import type { ApiRuntimeEnv } from "../src/bindings";
import type {
  ActivityLogHistogramResponse,
  ActivityLogListResponse,
  ActivityLogTraceResponse,
} from "../src/contract/logs";
import type { LogsApiService, ResolvedLogsListQuery } from "../src/routes/logs";
import { fakeEnv } from "../test-support/fakes";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const profileId = "00000000-0000-4000-8000-000000000111";
const otherProfileId = "00000000-0000-4000-8000-000000000112";
const channelId = "00000000-0000-4000-8000-000000000201";
const keyId = "00000000-0000-4000-8000-000000000301";
const userId = "00000000-0000-4000-8000-000000000011";
const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";

const env: ApiRuntimeEnv = fakeEnv({
  ALLOWED_ORIGINS: "http://localhost:3000",
  APP_URL: "http://localhost:3000",
  ENVIRONMENT: "test",
  VERSION: "1.0.0-target.0",
});

function actorFor(role: WorkspaceRole, overrides: Partial<ResolvedActor> = {}): ResolvedActor {
  return {
    authUserId: `${role}-subject`,
    claims: {
      organizationId: workspaceId,
      organizationRole: role,
      subject: `${role}-subject`,
      userId,
    },
    displayName: `${role} user`,
    email: `${role}@example.test`,
    isInstallationOwner: false,
    role,
    userId,
    workspace: {
      id: workspaceId,
      name: "Alpha",
      slug: "alpha",
    },
    ...overrides,
  };
}

interface RecordedCalls {
  histogram?: {
    actor: ResolvedActor;
    query: Parameters<LogsApiService["histogram"]>[1];
  };
  list?: {
    actor: ResolvedActor;
    query: ResolvedLogsListQuery;
  };
  trace?: {
    actor: ResolvedActor;
    auditRead: boolean;
    traceId: string;
  };
  export?: {
    actor: ResolvedActor;
    query: Parameters<LogsApiService["export"]>[1];
  };
}

function recordingService(overrides: Partial<LogsApiService> = {}) {
  const calls: RecordedCalls = {};
  const service: LogsApiService = {
    export: (actor, query) => {
      calls.export = { actor, query };
      return Effect.succeed(
        new Response("[", {
          headers: {
            "Cache-Control": "private, no-store",
            "Content-Disposition": 'attachment; filename="medias-logs-test.json"',
            "Content-Type": "application/json; charset=utf-8",
          },
          status: 200,
        }),
      );
    },
    histogram: (actor, query) => {
      calls.histogram = { actor, query };
      const result: ActivityLogHistogramResponse = {
        bucket_seconds: 3600,
        buckets: [],
        from: query.from.toISOString(),
        source: "raw",
        summary: {
          avg_duration_ms: 0,
          error_count: 0,
          error_rate: 0,
          max_duration_ms: 0,
          p95_duration_ms: null,
          total_events: 0,
        },
        to: query.to.toISOString(),
      };
      return Effect.succeed(result);
    },
    list: (actor, query) => {
      calls.list = { actor, query };
      const result: ActivityLogListResponse = {
        entries: [],
        has_more: false,
        newest_cursor: "",
        next_cursor: null,
        retention_days: query.retentionDays,
      };
      return Effect.succeed(result);
    },
    trace: (actor, traceIdValue, auditRead) => {
      calls.trace = { actor, auditRead, traceId: traceIdValue };
      const result: ActivityLogTraceResponse = {
        finished_at: "2026-01-01T00:00:00.000Z",
        span_count: 0,
        spans: [],
        started_at: "2026-01-01T00:00:00.000Z",
        status: "succeeded",
        total_duration_ms: 0,
        trace_id: traceIdValue,
        truncated: false,
      };
      return Effect.succeed(result);
    },
    ...overrides,
  };
  return { calls, service };
}

function appWith(actor: ResolvedActor, service: LogsApiService) {
  return createApiApp({
    logsService: service,
    resolveActor: async () => actor,
    verifyJwtToken: async () => ({
      email: actor.email,
      name: actor.displayName ?? "Test User",
      subject: actor.authUserId,
    }),
  });
}

function get(
  app: ReturnType<typeof createApiApp>,
  path: string,
  headers: Record<string, string> = {},
) {
  return app.request(
    path,
    {
      headers: {
        Authorization: "Bearer test-only.jwt",
        "X-Request-ID": "request-logs-test",
        ...headers,
      },
      method: "GET",
    },
    env,
  );
}

async function errorOf(response: Response): Promise<{ code: string; message: string }> {
  const body = await response.json<{ error: { code: string; message: string } }>();
  return { code: body.error.code, message: body.error.message };
}

type EncodedCursor = {
  readonly v: 1;
  readonly k: "position" | "duration" | "tail";
  readonly t: string;
  readonly id: string;
  readonly d?: number | null;
};

function encodeBase64Url(value: EncodedCursor): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

const validCursor = (raw: string) =>
  encodeBase64Url({
    v: 1,
    k: "position",
    t: raw,
    id: "00000000-0000-4000-8000-000000000901",
  });

describe("logs capability and guards", () => {
  it("grants logs:read to admin, editor, and installation owners but not viewers", () => {
    expect(API_KEY_PERMISSIONS).toContain("logs:read");
    expect(can("admin", false, "logs:read")).toBe(true);
    expect(can("editor", false, "logs:read")).toBe(true);
    expect(can("viewer", false, "logs:read")).toBe(false);
    expect(can("viewer", true, "logs:read")).toBe(true);
  });

  it.each([
    "/api/v1/logs",
    "/api/v1/logs/histogram",
    "/api/v1/logs/traces/" + traceId,
    "/api/v1/logs/export",
  ])("denies a viewer on %s before calling the logs service", async (path) => {
    const { calls, service } = recordingService();
    const response = await get(appWith(actorFor("viewer"), service), path);
    expect(response.status).toBe(403);
    expect(await errorOf(response)).toMatchObject({
      code: "forbidden_role",
      message: "Your workspace role cannot read activity logs.",
    });
    expect(calls).toEqual({});
  });

  it("allows editors and administrators with logs:read", async () => {
    for (const role of ["editor", "admin"] as const) {
      const { service } = recordingService();
      const response = await get(appWith(actorFor(role), service), "/api/v1/logs");
      expect(response.status, role).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    }
  });

  it("allows an installation owner regardless of workspace role", async () => {
    const { calls, service } = recordingService();
    const response = await get(
      appWith(actorFor("viewer", { isInstallationOwner: true }), service),
      "/api/v1/logs",
    );
    expect(response.status).toBe(200);
    expect(calls.list).toBeDefined();
  });

  it("requires audit:read in addition to logs:read for audit visibility", () => {
    expect(canReadAudit(actorFor("admin"))).toBe(true);
    expect(canReadAudit(actorFor("editor"))).toBe(false);
    expect(canReadAudit(actorFor("viewer", { isInstallationOwner: true }))).toBe(true);
    expect(
      canReadAudit(
        actorFor("admin", {
          apiKey: { id: keyId, permissions: ["logs:read"] },
        }),
      ),
    ).toBe(false);
    expect(
      canReadAudit(
        actorFor("admin", {
          apiKey: { id: keyId, permissions: ["logs:read", "audit:read"] },
        }),
      ),
    ).toBe(true);
    expect(
      canReadAudit(
        actorFor("editor", {
          apiKey: { id: keyId, permissions: ["logs:read", "audit:read"] },
        }),
      ),
    ).toBe(false);
  });

  it("passes auditRead=false for editors and API keys without audit:read", async () => {
    for (const actor of [
      actorFor("editor"),
      actorFor("admin", { apiKey: { id: keyId, permissions: ["logs:read"] } }),
    ]) {
      const { calls, service } = recordingService();
      const app = appWith(actor, service);
      const list = await get(
        app,
        `/api/v1/logs?category=audit,publishing&brand_profile_id=${profileId}`,
      );
      expect(list.status).toBe(200);
      expect(calls.list?.query.auditRead).toBe(false);
      expect(calls.list?.query.category).toEqual(["audit", "publishing"]);
      expect(calls.list?.query.brandProfileId).toBe(profileId);

      const histogram = await get(
        app,
        `/api/v1/logs/histogram?category=audit&exclude_category=media&days=30`,
      );
      expect(histogram.status).toBe(200);
      expect(calls.histogram?.query.auditRead).toBe(false);

      const trace = await get(app, `/api/v1/logs/traces/${traceId}`);
      expect(trace.status).toBe(200);
      expect(calls.trace?.auditRead).toBe(false);

      const exported = await get(app, `/api/v1/logs/export?format=csv`);
      expect(exported.status).toBe(200);
      expect(calls.export?.query.auditRead).toBe(false);
    }
  });

  it("passes auditRead=true for admins and admin keys carrying audit:read", async () => {
    for (const actor of [
      actorFor("admin"),
      actorFor("admin", {
        apiKey: { id: keyId, permissions: ["logs:read", "audit:read"] },
      }),
    ]) {
      const { calls, service } = recordingService();
      const response = await get(appWith(actor, service), "/api/v1/logs?category=audit");
      expect(response.status).toBe(200);
      expect(calls.list?.query.auditRead).toBe(true);
    }
  });

  it("blocks bulk export while impersonating but keeps list readable", async () => {
    const { calls, service } = recordingService();
    const app = appWith(actorFor("admin", { impersonatedBy: "operator-subject" }), service);
    const exported = await get(app, "/api/v1/logs/export?format=ndjson");
    expect(exported.status).toBe(403);
    expect(await errorOf(exported)).toMatchObject({
      code: "impersonation_restricted",
      message: "This action is not available while viewing as another user.",
    });
    expect(calls.export).toBeUndefined();

    const list = await get(app, "/api/v1/logs");
    expect(list.status).toBe(200);
    expect(calls.list).toBeDefined();
  });

  it("wires the API key scope for every logs read route", () => {
    const routes = [
      ["GET", "/api/v1/logs"],
      ["HEAD", "/api/v1/logs"],
      ["GET", "/api/v1/logs/histogram"],
      ["GET", "/api/v1/logs/traces/:traceId"],
      ["GET", "/api/v1/logs/export"],
    ] as const;
    const keyActor = actorFor("editor", {
      apiKey: { id: keyId, permissions: ["logs:read"] },
    });
    const wrongScope = actorFor("editor", {
      apiKey: { id: keyId, permissions: ["content:read"] },
    });
    for (const [method, route] of routes) {
      const request = new Request("https://api.example.test/api/v1/logs", { method });
      expect(apiKeyScope(method, route), route).toBe("logs:read");
      expect(apiKeyAllowed(keyActor, method, route, request), route).toBe(true);
      expect(apiKeyAllowed(wrongScope, method, route, request), route).toBe(false);
    }
  });
});

describe("logs query resolution", () => {
  it("passes defaults for list: 7 day window, newest first, limit 50, retention 90", async () => {
    const { calls, service } = recordingService();
    const before = Date.now();
    const response = await get(appWith(actorFor("admin"), service), "/api/v1/logs");
    const after = Date.now();
    expect(response.status).toBe(200);
    const query = calls.list?.query;
    expect(query).toBeDefined();
    expect(query?.limit).toBe(50);
    expect(query?.sort).toBe("occurred_at_desc");
    expect(query?.retentionDays).toBe(90);
    expect(query?.brandProfileId).toBeUndefined();
    expect(query?.to.getTime()).toBeGreaterThanOrEqual(before);
    expect(query?.to.getTime()).toBeLessThanOrEqual(after);
    expect((query?.to.getTime() ?? 0) - (query?.from.getTime() ?? 0)).toBe(7 * 86_400_000);
  });

  it("honors days, from, and to bounds", async () => {
    const { calls, service } = recordingService();
    const app = appWith(actorFor("admin"), service);
    expect((await get(app, "/api/v1/logs?days=30")).status).toBe(200);
    expect((calls.list?.query.to.getTime() ?? 0) - (calls.list?.query.from.getTime() ?? 0)).toBe(
      30 * 86_400_000,
    );

    expect(
      (await get(app, "/api/v1/logs?from=2026-01-01T00:00:00Z&to=2026-01-31T00:00:00Z")).status,
    ).toBe(200);
    expect(calls.list?.query.from.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(calls.list?.query.to.toISOString()).toBe("2026-01-31T00:00:00.000Z");

    expect((await get(app, "/api/v1/logs?to=2026-02-01T00:00:00Z&days=3")).status).toBe(200);
    expect(calls.list?.query.from.toISOString()).toBe("2026-01-29T00:00:00.000Z");
    expect(calls.list?.query.to.toISOString()).toBe("2026-02-01T00:00:00.000Z");

    const recentFrom = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const before = Date.now();
    expect((await get(app, `/api/v1/logs?from=${encodeURIComponent(recentFrom)}`)).status).toBe(
      200,
    );
    expect(calls.list?.query.from.toISOString()).toBe(new Date(recentFrom).toISOString());
    expect(calls.list?.query.to.getTime()).toBeGreaterThanOrEqual(before);
  });

  it.each([
    ["days=0", "days must be between 1 and 90."],
    ["days=91", "days must be between 1 and 90."],
    ["buckets=11", "buckets must be between 12 and 96."],
    ["buckets=97", "buckets must be between 12 and 96."],
    ["limit=0", "limit must be between 1 and 100."],
    ["limit=101", "limit must be between 1 and 100."],
    ["min_duration_ms=-1", "min_duration_ms must be an integer."],
    ["from=2026-01-01", "from must be an RFC3339 timestamp."],
    ["category=unknown", "category is invalid."],
    ["category=audit,unknown", "category is invalid."],
    ["status=succeeded,unknown", "status is invalid."],
    ["platform=myspace", "platform is invalid."],
    ["source=cli", "source is invalid."],
    ["service=browser", "service is invalid."],
    ["http_method=TRACE", "http_method is invalid."],
    ["http_status=4x", "http_status must be a status code or class such as 4xx."],
    ["http_status=600", "http_status must be a status code or class such as 4xx."],
    ["platform_account_id=nope", "platform_account_id must be a valid UUID."],
    ["post_id=nope", "post_id must be a valid UUID."],
    ["brand_profile_id=nope", "brand_profile_id must be a valid UUID or all."],
    ["has_error=yes", "has_error must be true or false."],
    ["sort=slowest", "sort must be occurred_at_desc, occurred_at_asc, or duration_desc."],
    ["format=xml", "format must be ndjson, csv, or json."],
    ["limit=5001", "limit must be between 1 and 5000."],
  ])("rejects %s", async (query, message) => {
    const { service } = recordingService();
    const path = query.startsWith("buckets=")
      ? `/api/v1/logs/histogram?${query}`
      : query.startsWith("format=") || query.startsWith("limit=5001")
        ? `/api/v1/logs/export?${query}`
        : `/api/v1/logs?${query}`;
    const response = await get(appWith(actorFor("admin"), service), path);
    expect(response.status).toBe(400);
    expect(await errorOf(response)).toEqual({ code: "invalid_request", message });
  });

  it("rejects invalid windows with invalid_range", async () => {
    const { service } = recordingService();
    const app = appWith(actorFor("admin"), service);
    const reversed = await get(
      app,
      "/api/v1/logs?from=2026-02-01T00:00:00Z&to=2026-01-01T00:00:00Z",
    );
    expect(reversed.status).toBe(400);
    expect(await errorOf(reversed)).toEqual({
      code: "invalid_range",
      message: "to must be at or after from.",
    });

    const tooLong = await get(
      app,
      "/api/v1/logs?from=2026-01-01T00:00:00Z&to=2026-04-02T00:00:00Z",
    );
    expect(tooLong.status).toBe(400);
    expect(await errorOf(tooLong)).toEqual({
      code: "invalid_range",
      message: "The requested range cannot exceed 90 days.",
    });

    const exact = await get(app, "/api/v1/logs?from=2026-01-01T00:00:00Z&to=2026-04-01T00:00:00Z");
    expect(exact.status).toBe(200);
  });

  it("accepts comma-separated and repeated list filters", async () => {
    const { calls, service } = recordingService();
    const response = await get(
      appWith(actorFor("admin"), service),
      `/api/v1/logs?category=media,publishing&status=succeeded&status=failed&platform=youtube,instagram&exclude_platform=facebook&exclude_category=queue,audit&source=api_key,webhook&exclude_status=pending&service=api,automation&http_method=POST&http_status=4xx&has_error=true&min_duration_ms=250&platform_account_id=${channelId}&api_key_id=${keyId}&q=%20Slow%20request%20`,
    );
    expect(response.status).toBe(200);
    expect(calls.list?.query).toMatchObject({
      category: ["media", "publishing"],
      status: ["succeeded", "failed"],
      platform: ["youtube", "instagram"],
      exclude_platform: ["facebook"],
      exclude_category: ["queue", "audit"],
      source: ["api_key", "webhook"],
      exclude_status: ["pending"],
      service: ["api", "automation"],
      http_method: "POST",
      http_status: "4xx",
      has_error: true,
      min_duration_ms: 250,
      platform_account_id: channelId,
      api_key_id: keyId,
      q: "Slow request",
    });
  });

  it("validates and decodes keyset cursors and live-tail cursors", async () => {
    const { calls, service } = recordingService();
    const app = appWith(actorFor("admin"), service);
    const cursor = validCursor("2026-01-01T00:00:00.000001Z");
    const tailCursor = encodeBase64Url({
      v: 1,
      k: "tail",
      t: "2026-01-01T00:00:00.000001Z",
      id: "00000000-0000-4000-8000-000000000901",
    });
    const accepted = await get(
      app,
      `/api/v1/logs?sort=occurred_at_asc&cursor=${encodeURIComponent(cursor)}&after=${encodeURIComponent(tailCursor)}`,
    );
    expect(accepted.status).toBe(200);
    expect(calls.list?.query.cursor).toEqual({
      kind: "position",
      occurredAtRaw: "2026-01-01T00:00:00.000001Z",
      id: "00000000-0000-4000-8000-000000000901",
    });
    expect(calls.list?.query.after).toEqual({
      insertedAtRaw: "2026-01-01T00:00:00.000001Z",
      id: "00000000-0000-4000-8000-000000000901",
    });

    const durationCursor = encodeBase64Url({
      v: 1,
      k: "duration",
      t: "2026-01-01T00:00:00.000001Z",
      id: "00000000-0000-4000-8000-000000000901",
      d: null,
    });
    const duration = await get(
      app,
      `/api/v1/logs?sort=duration_desc&cursor=${encodeURIComponent(durationCursor)}`,
    );
    expect(duration.status).toBe(200);
    expect(calls.list?.query.cursor).toEqual({
      kind: "duration",
      durationMs: null,
      occurredAtRaw: "2026-01-01T00:00:00.000001Z",
      id: "00000000-0000-4000-8000-000000000901",
    });

    for (const query of [
      "cursor=not-a-cursor",
      `cursor=${encodeURIComponent(Buffer.from("{}").toString("base64url"))}`,
      `cursor=${encodeURIComponent(durationCursor)}`,
      `after=${encodeURIComponent(durationCursor)}`,
    ]) {
      const response = await get(app, `/api/v1/logs?${query}`);
      expect(response.status, query).toBe(400);
      expect((await errorOf(response)).code, query).toBe("invalid_request");
    }
  });

  it("rejects cursors and after tokens with impossible calendar timestamps", async () => {
    const { calls, service } = recordingService();
    const app = appWith(actorFor("admin"), service);
    for (const timestamp of [
      "2026-99-99T99:99:99.000000Z",
      "2026-02-30T00:00:00.000000Z",
      "2026-13-01T00:00:00.000000Z",
      "0000-01-01T00:00:00.000000Z",
    ]) {
      const cursor = validCursor(timestamp);
      for (const param of ["cursor", "after"] as const) {
        for (const path of ["/api/v1/logs", "/api/v1/logs/export"]) {
          const token =
            param === "cursor"
              ? cursor
              : encodeBase64Url({
                  v: 1,
                  k: "tail",
                  t: timestamp,
                  id: "00000000-0000-4000-8000-000000000901",
                });
          const response = await get(app, `${path}?${param}=${encodeURIComponent(token)}`);
          expect(response.status, `${path} ${param} ${timestamp}`).toBe(400);
          expect(await errorOf(response)).toEqual({
            code: "invalid_request",
            message:
              param === "cursor"
                ? "The pagination cursor is invalid."
                : "The after cursor is invalid.",
          });
        }
      }
    }
    expect(calls).toEqual({});
  });

  it("resolves X-Brand-Profile-ID and explicit brand_profile_id precedence", async () => {
    const { calls, service } = recordingService();
    const app = appWith(actorFor("admin"), service);

    expect((await get(app, `/api/v1/logs?brand_profile_id=${profileId}`)).status).toBe(200);
    expect(calls.list?.query.brandProfileId).toBe(profileId);

    expect(
      (
        await get(app, `/api/v1/logs`, {
          "X-Brand-Profile-ID": otherProfileId.toUpperCase(),
        })
      ).status,
    ).toBe(200);
    expect(calls.list?.query.brandProfileId).toBe(otherProfileId);

    expect(
      (
        await get(app, `/api/v1/logs?brand_profile_id=${profileId}`, {
          "X-Brand-Profile-ID": otherProfileId,
        })
      ).status,
    ).toBe(200);
    expect(calls.list?.query.brandProfileId).toBe(profileId);

    expect(
      (
        await get(app, "/api/v1/logs?brand_profile_id=all", {
          "X-Brand-Profile-ID": otherProfileId,
        })
      ).status,
    ).toBe(200);
    expect(calls.list?.query.brandProfileId).toBeUndefined();

    expect(
      (
        await get(app, "/api/v1/logs", {
          "X-Brand-Profile-ID": "all",
        })
      ).status,
    ).toBe(200);
    expect(calls.list?.query.brandProfileId).toBeUndefined();

    const invalidHeader = await get(app, "/api/v1/logs", {
      "X-Brand-Profile-ID": "not-a-uuid",
    });
    expect(invalidHeader.status).toBe(400);
    expect(await errorOf(invalidHeader)).toEqual({
      code: "invalid_request",
      message: "X-Brand-Profile-ID must be a valid UUID or all.",
    });
  });

  it("resolves histogram buckets and export format/limit defaults", async () => {
    const { calls, service } = recordingService();
    const app = appWith(actorFor("admin"), service);
    expect((await get(app, "/api/v1/logs/histogram")).status).toBe(200);
    expect(calls.histogram?.query.buckets).toBe(48);
    expect((await get(app, "/api/v1/logs/histogram?buckets=12")).status).toBe(200);
    expect(calls.histogram?.query.buckets).toBe(12);

    expect((await get(app, "/api/v1/logs/export?format=csv&limit=5000")).status).toBe(200);
    expect(calls.export?.query.format).toBe("csv");
    expect(calls.export?.query.limit).toBe(5000);
    expect((await get(app, "/api/v1/logs/export?format=json")).status).toBe(200);
    expect(calls.export?.query.format).toBe("json");
    expect(calls.export?.query.limit).toBe(1000);
    expect((await get(app, "/api/v1/logs/export")).status).toBe(200);
    expect(calls.export?.query.format).toBe("ndjson");
  });

  it("validates the trace path parameter", async () => {
    const { calls, service } = recordingService();
    const app = appWith(actorFor("admin"), service);
    expect((await get(app, `/api/v1/logs/traces/${traceId}`)).status).toBe(200);
    expect(calls.trace?.traceId).toBe(traceId);

    for (const bad of ["short", "has%20space", "bad%00control"]) {
      const response = await get(app, `/api/v1/logs/traces/${bad}`);
      expect(response.status, bad).toBe(400);
      expect(await errorOf(response)).toEqual({
        code: "invalid_request",
        message:
          "traceId must contain 8 to 128 characters without whitespace or control characters.",
      });
    }
  });

  it("rejects undeclared query parameters on every logs read route", async () => {
    const { service } = recordingService();
    const app = appWith(actorFor("admin"), service);
    for (const path of [
      "/api/v1/logs",
      "/api/v1/logs/histogram",
      `/api/v1/logs/traces/${traceId}`,
      "/api/v1/logs/export",
    ]) {
      const response = await get(app, `${path}?unexpected=1`);
      expect(response.status, path).toBe(400);
      expect(await errorOf(response)).toEqual({
        code: "invalid_request",
        message: 'The query parameter "unexpected" is not supported.',
      });
    }
  });

  it("reads retention days from the worker environment when present", async () => {
    const { calls, service } = recordingService();
    const app = appWith(actorFor("admin"), service);
    const customEnv = fakeEnv({
      ...env,
      ACTIVITY_LOG_RETENTION_DAYS: "30",
    } as ApiRuntimeEnv);
    const response = await app.request(
      "/api/v1/logs",
      { headers: { Authorization: "Bearer test-only.jwt" }, method: "GET" },
      customEnv,
    );
    expect(response.status).toBe(200);
    expect(calls.list?.query.retentionDays).toBe(30);
  });
});
