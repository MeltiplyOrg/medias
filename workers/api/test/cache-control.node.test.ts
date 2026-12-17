import { createBetterAuth, type BetterAuthInstance } from "@medias/auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { Effect } from "effect";
import { Hono } from "hono";
import { describe, expect, it } from "vite-plus/test";

import { createApiApp } from "../src/app";
import { authPolicyHandler } from "../src/auth-policy";
import {
  apiBindings,
  type ApiRuntimeEnv,
  type ApiWorkerEnvironment,
  type AutomationRelayStub,
  type DatabaseBinding,
} from "../src/bindings";
import { getImpersonationStatus } from "../src/contract/impersonation";
import { listOperatorAuditEntries } from "../src/contract/operator-audit";
import {
  inspectOperatorUser,
  inspectOperatorWorkspace,
  searchOperatorUsers,
  searchOperatorWorkspaces,
} from "../src/contract/operator-management";
import { registerQuery } from "../src/contract/register";
import { getWorkspaceInvitation } from "../src/contract/workspaces";
import type { OAuthStatePromiseStub } from "../src/oauth-state-client";
import type { OperatorManagementService } from "../src/operator-management";

const origin = "https://staging.example.com";
const operatorHost = "ops.staging.example.com";

const stagingEnv: ApiRuntimeEnv = {
  ALLOWED_ORIGINS: origin,
  APP_URL: origin,
  ASSETS: {} as R2Bucket,
  AUTH_SETUP_SECRET: "staging-bootstrap-placeholder-not-a-real-secret",
  AUTOMATION: {} as AutomationRelayStub,
  BETTER_AUTH_SECRET: "staging-auth-secret-32-chars-minimum",
  DB_AUTHENTICATED: {} as Hyperdrive,
  DB_SYSTEM: {} as Hyperdrive,
  ENVIRONMENT: "staging",
  MAIL: { send: async () => ({ messageId: "test-message" }) },
  MAIL_FROM_ADDRESS: "no-reply@staging.example.com",
  MAIL_FROM_NAME: "Medias Staging",
  OAUTH_STATE: {} as DurableObjectNamespace<OAuthStatePromiseStub>,
  OPERATOR_HOSTNAME: operatorHost,
  R2_ACCESS_KEY_ID: "r2-access-key",
  R2_ACCOUNT_ID: "r2-account",
  R2_BUCKET_NAME: "assets",
  R2_SECRET_ACCESS_KEY: "r2-secret",
  TOKEN_ENCRYPTION_KEY: "token-key",
  VERSION: "test",
};

async function createMemoryBetterAuthWithCookie() {
  const now = new Date();
  const store = {
    account: [
      {
        id: "account-1",
        accountId: "user-1",
        providerId: "credential",
        userId: "user-1",
        password: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    deviceCode: [],
    jwks: [],
    session: [],
    twoFactor: [],
    user: [],
    verification: [],
  };
  const rawAuth = await createBetterAuth({
    baseURL: origin,
    database: memoryAdapter(store),
    requireEmailVerification: false,
    secret: "medias-local-auth-secret-32-chars-long",
  });
  const signUp = await rawAuth.handler(
    new Request(`${origin}/api/auth/sign-up/email`, {
      body: JSON.stringify({
        email: "cache-test@example.com",
        name: "Cache Test",
        password: "CacheTestPassword123!",
      }),
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
      },
      method: "POST",
    }),
  );
  expect(signUp.status).toBe(200);
  const cookie = signUp.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
  expect(cookie).toContain("session_token=");
  const env: ApiRuntimeEnv = { ...stagingEnv, DEPLOYMENT_MODE: "cloud", ENVIRONMENT: "test" };
  const policyAuth = authPolicyHandler(env, {} as DatabaseBinding, rawAuth);
  return { cookie, policyAuth, rawAuth };
}

describe("API Workers Cache fail-closed Cache-Control headers", () => {
  it("marks authenticated Better Auth GET endpoints no-store while keeping JWKS publicly cacheable", async () => {
    const { cookie, policyAuth } = await createMemoryBetterAuthWithCookie();
    const app = createApiApp({
      authRateLimiter: async () => ({ status: "ok" }),
      betterAuth: policyAuth,
    });

    for (const path of ["/api/auth/token", "/api/auth/list-sessions", "/api/auth/list-accounts"]) {
      const direct = await policyAuth.handler(
        new Request(`${origin}${path}`, { headers: { Cookie: cookie, Origin: origin } }),
      );
      expect(direct.status).toBe(200);
      expect(direct.headers.get("Cache-Control")).toContain("no-store");

      const proxied = await app.fetch(
        new Request(`${origin}${path}`, { headers: { Cookie: cookie, Origin: origin } }),
        stagingEnv,
      );
      expect(proxied.status).toBe(200);
      expect(proxied.headers.get("Cache-Control")).toContain("no-store");
    }

    const jwks = await app.fetch(new Request(`${origin}/api/auth/jwks`), stagingEnv);
    expect(jwks.status).toBe(200);
    expect(jwks.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(jwks.headers.get("ETag")).toMatch(/^"[0-9a-f]{64}"$/);
  });

  it("overrides permissive Cache-Control on non-JWKS auth routes and preserves Set-Cookie headers", async () => {
    const fakeAuth: BetterAuthInstance = {
      getSession: async () => null,
      handler: async (request) => {
        const path = new URL(request.url).pathname;
        if (path === "/api/auth/jwks") {
          return new Response("broken", { status: 500 });
        }
        const headers = new Headers({
          "Cache-Control": "public, max-age=60",
          "Content-Type": "application/json",
        });
        headers.append("Set-Cookie", "a=1; Path=/; HttpOnly");
        headers.append("Set-Cookie", "b=2; Path=/; HttpOnly");
        return new Response(JSON.stringify({ token: "secret-jwt" }), { headers, status: 200 });
      },
    };
    const app = createApiApp({
      authRateLimiter: async () => ({ status: "ok" }),
      betterAuth: fakeAuth,
    });

    const tokenResponse = await app.fetch(new Request(`${origin}/api/auth/token`), stagingEnv);
    expect(tokenResponse.status).toBe(200);
    expect(tokenResponse.headers.get("Cache-Control")).toBe("private, no-store");
    expect(tokenResponse.headers.getSetCookie()).toEqual([
      "a=1; Path=/; HttpOnly",
      "b=2; Path=/; HttpOnly",
    ]);

    const brokenJwks = await app.fetch(new Request(`${origin}/api/auth/jwks`), stagingEnv);
    expect(brokenJwks.status).toBe(500);
    expect(brokenJwks.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("marks operator GET routes and unauthorized rejections private, no-store", async () => {
    expect(searchOperatorUsers.noStore).toBe("private");
    expect(inspectOperatorUser.noStore).toBe("private");
    expect(searchOperatorWorkspaces.noStore).toBe("private");
    expect(inspectOperatorWorkspace.noStore).toBe("private");
    expect(listOperatorAuditEntries.noStore).toBe("private");
    expect(getImpersonationStatus.noStore).toBe("private");

    const notImplemented = () => Effect.die(new Error("unused"));
    const operatorManagementService: OperatorManagementService = {
      banUser: notImplemented,
      inspectUser: notImplemented,
      inspectWorkspace: notImplemented,
      listAudit: () =>
        Effect.succeed({
          entries: [],
          has_more: false,
          limit: 50,
          offset: 0,
        }),
      searchUsers: () =>
        Effect.succeed({
          has_more: false,
          limit: 50,
          offset: 0,
          users: [],
        }),
      searchWorkspaces: () =>
        Effect.succeed({
          has_more: false,
          limit: 50,
          offset: 0,
          workspaces: [],
        }),
      setPublishingFrozen: notImplemented,
      setWorkspaceOverrides: notImplemented,
      suspendWorkspace: notImplemented,
      unbanUser: notImplemented,
    };

    const app = createApiApp({
      operatorManagementService,
      verifyAccessToken: async () => ({
        email: "ops@example.com",
        subject: "operator-1",
      }),
    });

    for (const path of [
      "/operator/v1/audit",
      "/operator/v1/users/search",
      "/operator/v1/workspaces/search",
    ]) {
      const allowed = await app.fetch(
        new Request(`https://${operatorHost}${path}`, {
          headers: { "Cf-Access-Jwt-Assertion": "valid-access-jwt" },
        }),
        stagingEnv,
      );
      expect(allowed.status).toBe(200);
      expect(allowed.headers.get("Cache-Control")).toBe("private, no-store");
    }

    const wrongHost = await app.fetch(new Request(`${origin}/operator/v1/audit`), stagingEnv);
    expect(wrongHost.status).toBe(403);
    expect(wrongHost.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("marks public invitation previews and unmatched 404 responses private, no-store", async () => {
    expect(getWorkspaceInvitation.noStore).toBe("private");

    const previewApp = new Hono<ApiWorkerEnvironment>();
    previewApp.use("*", async (c, next) => {
      c.set("bindings", apiBindings(c.env));
      c.set("requestId", "req-cache-test");
      c.set("traceId", "trace-cache-test");
      await next();
    });
    registerQuery(previewApp, getWorkspaceInvitation, () =>
      Effect.succeed({
        email: "invitee@example.com",
        expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        role: "editor" as const,
        status: "pending" as const,
        workspace_name: "Alpha Workspace",
      }),
    );
    const preview = await previewApp.fetch(
      new Request(`${origin}/api/v1/workspace-invitations/test-invite-token`),
      stagingEnv,
    );
    expect(preview.status).toBe(200);
    expect(preview.headers.get("Cache-Control")).toBe("private, no-store");

    const app = createApiApp();
    const invalidToken = await app.fetch(
      new Request(`${origin}/api/v1/workspace-invitations/short`),
      stagingEnv,
    );
    expect(invalidToken.status).toBe(400);
    expect(invalidToken.headers.get("Cache-Control")).toBe("private, no-store");

    const unmatched = await app.fetch(new Request(`${origin}/does-not-exist`), stagingEnv);
    expect(unmatched.status).toBe(404);
    expect(unmatched.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
