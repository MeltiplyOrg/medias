import { describe, expect, it } from "vite-plus/test";

import type { ResolvedActor } from "../src/actor-types";
import { csvCell } from "../src/activity-logs/export";
import { buildRawHistogramQuery } from "../src/activity-logs/queries";
import { createApiApp } from "../src/app";
import type { ApiRuntimeEnv } from "../src/bindings";
import { fakeEnv } from "../test-support/fakes";

describe("logs export CSV cell escaping", () => {
  it.each([
    [" =1+1", "' =1+1"],
    ['\n=HYPERLINK("https://evil.example","x")', `"'\n=HYPERLINK(""https://evil.example"",""x"")"`],
    ["\uFEFF=1+1", "'\uFEFF=1+1"],
    ["\tfoo", "'\tfoo"],
    ["\r=1+1", `"'\r=1+1"`],
    ["\u000B=1+1", "'\u000B=1+1"],
    ["=1+1", "'=1+1"],
    ["+cmd", "'+cmd"],
    ["-cmd", "'-cmd"],
    ["@cmd", "'@cmd"],
    ['a "quote", comma', '"a ""quote"", comma"'],
  ])("escapes %j", (input, expected) => {
    expect(csvCell(input)).toBe(expected);
  });
});

describe("logs export eager first chunk", () => {
  it("returns an error response instead of 200 when the first export chunk cannot be loaded", async () => {
    const workspaceId = "00000000-0000-4000-8000-000000000001";
    const userId = "00000000-0000-4000-8000-000000000011";
    const admin: ResolvedActor = {
      authUserId: "admin-subject",
      claims: {
        organizationId: workspaceId,
        organizationRole: "admin",
        subject: "admin-subject",
        userId,
      },
      displayName: "Admin User",
      email: "admin@example.test",
      isInstallationOwner: false,
      role: "admin",
      userId,
      workspace: { id: workspaceId, name: "Alpha", slug: "alpha" },
    };
    const baseEnv: ApiRuntimeEnv = fakeEnv({
      ALLOWED_ORIGINS: "http://localhost:3000",
      APP_URL: "http://localhost:3000",
      ENVIRONMENT: "test",
      VERSION: "1.0.0-target.0",
    });
    const unreachable =
      "postgres://medias_rls:medias-authenticated-local@127.0.0.1:1/medias?sslmode=disable";
    const failingEnv: ApiRuntimeEnv = {
      ...baseEnv,
      DB_AUTHENTICATED: { connectionString: unreachable } as Hyperdrive,
      DB_SYSTEM: {
        connectionString: unreachable.replace("medias_rls", "medias_system"),
      } as Hyperdrive,
    };
    const app = createApiApp({
      resolveActor: async () => admin,
      verifyJwtToken: async () => ({
        email: admin.email,
        name: admin.displayName ?? "Test User",
        subject: admin.authUserId,
      }),
    });

    const response = await app.request(
      "/api/v1/logs/export?format=ndjson&from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z",
      {
        headers: {
          Authorization: "Bearer test-only.jwt",
          "X-Request-ID": "request-logs-export-failure",
        },
        method: "GET",
      },
      failingEnv,
    );

    expect(response.status).toBe(500);
    expect(response.headers.get("Content-Disposition")).toBeNull();
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(await response.json()).toMatchObject({
      error: { code: "internal_error", message: "An unexpected error occurred." },
    });
  });
});

describe("raw histogram snapshot query", () => {
  it("computes buckets and summary from one filtered CTE in a single statement", () => {
    const from = new Date("2026-12-01T00:00:00Z");
    const to = new Date("2026-12-02T00:00:00Z");
    const query = buildRawHistogramQuery(
      { auditRead: true, from, retentionDays: 90, to },
      "00000000-0000-4000-8000-000000000001",
      { bucketSeconds: 1800, count: 48, gridStartMs: from.getTime() },
    );

    expect(query.sql).toContain("WITH filtered AS");
    expect(query.sql.match(/FROM activity_logs l/g) ?? []).toHaveLength(1);
    expect(query.sql.match(/FROM filtered/g) ?? []).toHaveLength(2);
    expect(query.sql).toContain("bucket_rows AS");
    expect(query.sql).toContain("summary AS");
    expect(query.sql).toContain("FROM summary s");
    expect(query.sql).not.toContain(";");
    const placeholders = [...query.sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1]));
    expect(Math.max(...placeholders)).toBe(query.values.length);
    expect(query.values).toHaveLength(5);
  });
});
