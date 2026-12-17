import { Effect } from "effect";
import type { WorkspaceCapability } from "@medias/domain";
import { describe, expect, it } from "vite-plus/test";

import type { ResolvedActor } from "../src/actor-types";
import { apiKeyAllowed, apiKeyScope } from "../src/api-key-scopes";
import { resolveExpiration } from "../src/api-keys";

const dayMs = 86_400_000;

function apiKeyActor(permissions: readonly WorkspaceCapability[]): ResolvedActor {
  return {
    apiKey: { id: "7677371e-8b58-4d80-b8b6-e3fc11225f2b", permissions },
    authUserId: "user_alpha",
    claims: {
      organizationId: "00000000-0000-4000-8000-000000000001",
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
      id: "00000000-0000-4000-8000-000000000001",
      name: "Alpha",
      slug: "alpha",
    },
  };
}

describe("apiKeyScope and apiKeyAllowed", () => {
  it("requires content:write to inspect an asset upload session that signs a PUT URL", () => {
    const route = "/api/v1/asset-upload-sessions/:sessionId";
    const request = new Request(
      "https://api.example.test/api/v1/asset-upload-sessions/00000000-0000-4000-8000-000000000002",
    );

    expect(apiKeyScope("GET", route)).toBe("content:write");
    expect(apiKeyAllowed(apiKeyActor(["content:read"]), "GET", route, request)).toBe(false);
    expect(apiKeyAllowed(apiKeyActor(["content:write"]), "GET", route, request)).toBe(true);
  });
});

describe("resolveExpiration", () => {
  const issued = new Date("2026-06-01T12:00:00.000Z");

  it("defaults to 90 days when expires_at is omitted", () => {
    const result = Effect.runSync(resolveExpiration(issued));

    expect(result.toISOString()).toBe(new Date(issued.getTime() + 90 * dayMs).toISOString());
  });

  it("clamps a 365-day expiration slightly ahead of server time due to positive client clock skew", () => {
    const skewed = new Date(issued.getTime() + 365 * dayMs + 30_000).toISOString();

    const result = Effect.runSync(resolveExpiration(issued, skewed));

    expect(result.toISOString()).toBe(new Date(issued.getTime() + 365 * dayMs).toISOString());
  });

  it("rejects past, non-ISO, and clearly over-limit expirations with 422", () => {
    for (const candidate of [
      issued.toISOString(),
      new Date(issued.getTime() - 1000).toISOString(),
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
