import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { API_KEY_PERMISSIONS, type WorkspaceCapability } from "@medias/domain";
import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";
import YAML from "yaml";

import type { ResolvedActor } from "../src/actor-types";
import { apiKeyAllowed, apiKeyScope } from "../src/api-key-scopes";
import { resolveExpiration } from "../src/api-keys";
import { createApiApp } from "../src/app";
import { honoPath } from "../src/contract/register";

const dayMs = 86_400_000;
const workspaceId = "00000000-0000-4000-8000-000000000001";
const otherWorkspaceId = "00000000-0000-4000-8000-000000000099";

interface OpenApiOperation {
  operationId?: string;
  security?: Array<Record<string, readonly string[]>>;
  "x-api-key-permission"?: string;
}

interface OpenApiDocument {
  paths: Record<
    string,
    Partial<Record<"get" | "post" | "put" | "patch" | "delete", OpenApiOperation>>
  >;
}

const openApi = YAML.parse(
  readFileSync(
    fileURLToPath(new URL("../../../packages/contracts/openapi.yaml", import.meta.url)),
    "utf8",
  ),
) as OpenApiDocument;

function apiKeyActor(permissions: readonly WorkspaceCapability[]): ResolvedActor {
  return {
    apiKey: { id: "7677371e-8b58-4d80-b8b6-e3fc11225f2b", permissions },
    authUserId: "user_alpha",
    claims: {
      organizationId: workspaceId,
      organizationRole: "editor",
      subject: "user_alpha",
      userId: "00000000-0000-4000-8000-000000000011",
    },
    displayName: "Alpha Editor",
    email: "alpha@example.com",
    isInstallationOwner: false,
    role: "editor",
    userId: "00000000-0000-4000-8000-000000000011",
    workspace: {
      id: workspaceId,
      name: "Alpha",
      slug: "alpha",
    },
  };
}

function concretePath(route: string, targetWorkspaceId = workspaceId): string {
  return route
    .replace(":workspaceId", targetWorkspaceId)
    .replace(/:[A-Za-z]+/g, "00000000-0000-4000-8000-000000000002");
}

function routeRequest(
  method: string,
  route: string,
  options: { headers?: Record<string, string>; targetWorkspaceId?: string } = {},
): Request {
  return new Request(`https://api.example.test${concretePath(route, options.targetWorkspaceId)}`, {
    headers: options.headers,
    method,
  });
}

describe("apiKeyScope and apiKeyAllowed", () => {
  it("requires content:write to inspect an asset upload session that signs a PUT URL", () => {
    const route = "/api/v1/asset-upload-sessions/:sessionId";
    const request = routeRequest("GET", route);

    expect(apiKeyScope("GET", route)).toBe("content:write");
    expect(apiKeyAllowed(apiKeyActor(["content:read"]), "GET", route, request)).toBe(false);
    expect(apiKeyAllowed(apiKeyActor(["content:write"]), "GET", route, request)).toBe(true);
  });

  it("matches every OpenAPI apiKeyBearer operation to a registered route and enforces exact scopes", () => {
    const registered = new Set(
      createApiApp().routes.map((entry) => `${entry.method.toUpperCase()} ${entry.path}`),
    );
    const methods = ["get", "post", "put", "patch", "delete"] as const;
    const allOperations = Object.entries(openApi.paths).flatMap(([openApiPath, pathItem]) => {
      const route = honoPath(openApiPath);
      return methods.flatMap((lowerMethod) => {
        const operation = pathItem[lowerMethod];
        if (!operation) return [];
        const method = lowerMethod.toUpperCase();
        const acceptsApiKey = (operation.security ?? []).some((entry) => "apiKeyBearer" in entry);
        return [{ acceptsApiKey, method, operation, route }];
      });
    });

    const sessionOnlyOperations = allOperations.filter((entry) => !entry.acceptsApiKey);
    const apiKeyOperations = allOperations.filter((entry) => entry.acceptsApiKey);
    const scopedApiKeyOperations = apiKeyOperations.filter(
      (entry) => !(entry.method === "GET" && entry.route === "/api/v1/users/me"),
    );
    const getScopedApiKeyOperations = scopedApiKeyOperations.filter(
      (entry) => entry.method === "GET",
    );

    expect(apiKeyOperations.length).toBeGreaterThanOrEqual(60);
    expect(sessionOnlyOperations.length).toBeGreaterThan(0);
    expect(getScopedApiKeyOperations.length).toBeGreaterThan(0);

    for (const { method, route } of sessionOnlyOperations) {
      expect(apiKeyScope(method, route), `${method} ${route}`).toBeUndefined();
      expect(
        apiKeyAllowed(apiKeyActor(API_KEY_PERMISSIONS), method, route, routeRequest(method, route)),
        `session-only route ${method} ${route} must deny API keys`,
      ).toBe(false);
    }

    for (const { method, route } of apiKeyOperations) {
      expect(registered.has(`${method} ${route}`), `${method} ${route} registered`).toBe(true);
    }

    expect(
      apiKeyOperations.some(
        (entry) => entry.method === "GET" && entry.route === "/api/v1/users/me",
      ),
    ).toBe(true);
    expect(
      apiKeyAllowed(
        apiKeyActor(["content:read"]),
        "GET",
        "/api/v1/users/me",
        routeRequest("GET", "/api/v1/users/me"),
      ),
    ).toBe(true);
    expect(
      apiKeyAllowed(
        apiKeyActor(["content:read"]),
        "HEAD",
        "/api/v1/users/me",
        routeRequest("HEAD", "/api/v1/users/me"),
      ),
    ).toBe(true);
    expect(
      apiKeyAllowed(
        apiKeyActor(API_KEY_PERMISSIONS),
        "POST",
        "/api/v1/users/me",
        routeRequest("POST", "/api/v1/users/me"),
      ),
    ).toBe(false);

    for (const { method, operation, route } of scopedApiKeyOperations) {
      const expectedScope = operation["x-api-key-permission"] as WorkspaceCapability | undefined;
      expect(expectedScope, `${method} ${route} x-api-key-permission`).toBeDefined();
      expect(apiKeyScope(method, route), `${method} ${route}`).toBe(expectedScope);

      const grantedActor = apiKeyActor([expectedScope!]);
      const otherScopesActor = apiKeyActor(
        API_KEY_PERMISSIONS.filter((permission) => permission !== expectedScope),
      );
      expect(
        apiKeyAllowed(grantedActor, method, route, routeRequest(method, route)),
        `${method} ${route} allows ${expectedScope}`,
      ).toBe(true);
      expect(
        apiKeyAllowed(otherScopesActor, method, route, routeRequest(method, route)),
        `${method} ${route} denies keys missing ${expectedScope}`,
      ).toBe(false);
    }

    for (const { operation, route } of getScopedApiKeyOperations) {
      const expectedScope = operation["x-api-key-permission"] as WorkspaceCapability;
      const grantedActor = apiKeyActor([expectedScope]);
      const otherScopesActor = apiKeyActor(
        API_KEY_PERMISSIONS.filter((permission) => permission !== expectedScope),
      );
      expect(
        apiKeyAllowed(grantedActor, "HEAD", route, routeRequest("HEAD", route)),
        `HEAD ${route} allows ${expectedScope}`,
      ).toBe(true);
      expect(
        apiKeyAllowed(otherScopesActor, "HEAD", route, routeRequest("HEAD", route)),
        `HEAD ${route} denies keys missing ${expectedScope}`,
      ).toBe(false);
    }
  });

  it("enforces case-insensitive workspace binding on both X-Workspace-ID headers and workspace paths", () => {
    const postsRoute = "/api/v1/posts";
    const auditRoute = "/api/v1/workspaces/:workspaceId/audit";
    const fullActor = apiKeyActor(API_KEY_PERMISSIONS);

    expect(
      apiKeyAllowed(
        fullActor,
        "GET",
        postsRoute,
        routeRequest("GET", postsRoute, {
          headers: { "X-Workspace-ID": `  ${workspaceId.toUpperCase()}  ` },
        }),
      ),
    ).toBe(true);
    expect(
      apiKeyAllowed(
        fullActor,
        "GET",
        postsRoute,
        routeRequest("GET", postsRoute, { headers: { "X-Workspace-ID": otherWorkspaceId } }),
      ),
    ).toBe(false);

    expect(
      apiKeyAllowed(
        fullActor,
        "GET",
        auditRoute,
        routeRequest("GET", auditRoute, { targetWorkspaceId: workspaceId.toUpperCase() }),
      ),
    ).toBe(true);
    expect(
      apiKeyAllowed(
        fullActor,
        "GET",
        auditRoute,
        routeRequest("GET", auditRoute, { targetWorkspaceId: otherWorkspaceId }),
      ),
    ).toBe(false);

    const sessionActor: ResolvedActor = { ...fullActor, apiKey: undefined };
    expect(
      apiKeyAllowed(
        sessionActor,
        "GET",
        "/api/v1/api-keys",
        routeRequest("GET", "/api/v1/api-keys"),
      ),
    ).toBe(true);
  });
});

describe("resolveExpiration", () => {
  const issued = new Date("2026-06-01T12:00:00.000Z");

  it("defaults to 90 days when expires_at is omitted", () => {
    const result = Effect.runSync(resolveExpiration(issued));

    expect(result.toISOString()).toBe(new Date(issued.getTime() + 90 * dayMs).toISOString());
  });

  it("accepts exact future boundaries up to 365 days without modification", () => {
    for (const deltaMs of [1000, 365 * dayMs]) {
      const target = new Date(issued.getTime() + deltaMs).toISOString();
      const result = Effect.runSync(resolveExpiration(issued, target));
      expect(result.toISOString()).toBe(target);
    }
  });

  it("clamps a 365-day expiration slightly ahead of server time due to positive client clock skew", () => {
    for (const skewMs of [30_000, 5 * 60_000]) {
      const skewed = new Date(issued.getTime() + 365 * dayMs + skewMs).toISOString();
      const result = Effect.runSync(resolveExpiration(issued, skewed));
      expect(result.toISOString()).toBe(new Date(issued.getTime() + 365 * dayMs).toISOString());
    }
  });

  it("rejects past, non-ISO, and clearly over-limit expirations with 422", () => {
    for (const candidate of [
      issued.toISOString(),
      new Date(issued.getTime() - 1000).toISOString(),
      new Date(issued.getTime() + 365 * dayMs + 5 * 60_000 + 1000).toISOString(),
      new Date(issued.getTime() + 365 * dayMs + 6 * 60_000).toISOString(),
      new Date(issued.getTime() + 366 * dayMs).toISOString(),
      "not-a-date",
    ]) {
      const error = Effect.runSync(Effect.flip(resolveExpiration(issued, candidate)));
      expect(error.status).toBe(422);
      expect(error.code).toBe("validation_error");
    }
  });
});
