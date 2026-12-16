import type { JwtIdentity } from "@medias/auth";
import type {
  CancelSelectionResult,
  ClaimSelectionResult,
  OAuthSelectionCandidate,
  OAuthSelectionInit,
  OAuthSelectionPublic,
  OAuthStateRecord,
} from "@medias/contracts";
import type { EffectTransactionClient } from "@medias/database";
import { isPlatform, PLATFORM_IDS, type Platform } from "@medias/domain";
import { Effect } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import {
  approveEmulatorOAuthConsent,
  startProviderEmulators,
  type ProviderEmulatorHarness,
} from "../../../scripts/lib/emulate-harness";
import { integrationDatabaseUrl } from "../../../scripts/lib/integration-database";
import type { ResolvedActor } from "../src/actor-resolution";
import { createApiApp } from "../src/app";
import type { ApiBindingServices, ApiRuntimeEnv } from "../src/bindings";
import { authenticatedPoolFor, systemPoolFor, withSystemTransactionEffect } from "../src/database";
import type { OAuthStatePromiseStub } from "../src/oauth-state-client";
import { tokenCipherFor } from "../src/token-credentials";
import { databaseOf, runnerFor } from "../test-support/bindings";
import { fakeOAuthStateNamespace } from "../test-support/fakes";

const connectionString = process.env.MEDIAS_DATABASE_TEST_URL;
if (!connectionString) {
  throw new Error("MEDIAS_DATABASE_TEST_URL is required for PostgreSQL integration suites");
}

const APP_URL = "http://localhost:3000";
const TOKEN_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef";

const alpha = {
  organizationId: "20000000-0000-4000-8000-000000000001",
  organizationRole: "admin",
  subject: "auth_user_local_alpha",
  userId: "10000000-0000-4000-8000-000000000001",
};

const brandProfileId = "a0000000-0000-4000-8000-000000000478";

function actorFor(): ResolvedActor {
  return {
    authUserId: alpha.subject,
    claims: alpha,
    displayName: "Emulate Route Actor",
    email: "alpha@medias.local",
    isInstallationOwner: true,
    role: "admin",
    userId: alpha.userId,
    workspace: {
      id: alpha.organizationId,
      name: "Alpha Workspace",
      slug: "alpha-workspace",
    },
  };
}

interface StoredSelection {
  readonly candidates: OAuthSelectionCandidate[];
  claimToken?: string;
  completed?: boolean;
  finalized: boolean;
  readonly init: OAuthSelectionInit;
}

function createInMemoryOAuthStateStub(): Partial<OAuthStatePromiseStub> {
  const states = new Map<string, OAuthStateRecord>();
  const selections = new Map<string, StoredSelection>();

  return {
    async appendSelectionCandidates(selectionId, candidates) {
      const entry = selections.get(selectionId);
      if (entry) entry.candidates.push(...candidates);
    },
    async cancelSelection(selectionId, actor): Promise<CancelSelectionResult> {
      const entry = selections.get(selectionId);
      if (
        !entry ||
        entry.init.organization_id !== actor.organizationId ||
        entry.init.user_id !== actor.userId
      ) {
        return { status: "not_found" };
      }
      selections.delete(selectionId);
      return { status: "cancelled" };
    },
    async claimSelection(selectionId, accountId, actor): Promise<ClaimSelectionResult> {
      const entry = selections.get(selectionId);
      if (
        !entry ||
        !entry.finalized ||
        entry.init.organization_id !== actor.organizationId ||
        entry.init.user_id !== actor.userId
      ) {
        return { status: "not_found" };
      }
      if (entry.completed) return { status: "replayed" };
      const candidate = entry.candidates.find((item) => item.account.id === accountId);
      if (!candidate) {
        return { message: "Selected account is invalid.", status: "invalid_account" };
      }
      const claimToken = crypto.randomUUID();
      entry.claimToken = claimToken;
      return {
        claimToken,
        encryptedConnection: candidate.encryptedConnection,
        organizationId: entry.init.organization_id,
        platform: entry.init.platform,
        status: "claimed",
        userId: entry.init.user_id,
      };
    },
    async completeSelection(selectionId, _accountId, claimToken) {
      const entry = selections.get(selectionId);
      if (!entry || entry.claimToken !== claimToken) return false;
      entry.completed = true;
      return true;
    },
    async consume(state) {
      const record = states.get(state) ?? null;
      states.delete(state);
      return record;
    },
    async create(state, record) {
      states.set(state, record);
    },
    async createSelection(selectionId, init) {
      selections.set(selectionId, { candidates: [], finalized: false, init });
    },
    async finalizeSelection(selectionId) {
      const entry = selections.get(selectionId);
      if (entry) entry.finalized = true;
    },
    async getSelection(selectionId, actor): Promise<OAuthSelectionPublic | null> {
      const entry = selections.get(selectionId);
      if (
        !entry ||
        !entry.finalized ||
        entry.completed ||
        entry.init.organization_id !== actor.organizationId ||
        entry.init.user_id !== actor.userId ||
        !isPlatform(entry.init.platform)
      ) {
        return null;
      }
      return {
        accounts: entry.candidates.map((candidate) => candidate.account),
        expires_at: new Date(entry.init.expires_at).toISOString(),
        id: selectionId,
        platform: entry.init.platform,
      };
    },
    async releaseSelectionClaim(selectionId, claimToken) {
      const entry = selections.get(selectionId);
      if (!entry || entry.claimToken !== claimToken) return false;
      entry.claimToken = undefined;
      return true;
    },
  };
}

let harness: ProviderEmulatorHarness | undefined;
let runtimeEnv: ApiRuntimeEnv | undefined;
const oauthStub = createInMemoryOAuthStateStub();

function activeHarness(): ProviderEmulatorHarness {
  if (!harness) {
    throw new Error("Emulator harness was not initialized");
  }
  return harness;
}

function activeRuntimeEnv(): ApiRuntimeEnv {
  if (!runtimeEnv) {
    throw new Error("API runtime environment was not initialized");
  }
  return runtimeEnv;
}

function runBound<A, E>(effect: Effect.Effect<A, E, ApiBindingServices>) {
  return runnerFor(activeRuntimeEnv())(effect);
}

function systemTransaction<A, E>(
  operation: (client: EffectTransactionClient) => Effect.Effect<A, E>,
): Promise<A> {
  return runBound(withSystemTransactionEffect(operation));
}

function buildApp() {
  return createApiApp({
    resolveActor: async () => actorFor(),
    verifyJwtToken: async (): Promise<JwtIdentity> => ({
      email: "alpha@medias.local",
      name: "Emulate Route Actor",
      subject: alpha.subject,
    }),
  });
}

function authHeaders(extra?: Record<string, string>) {
  return {
    Accept: "application/json",
    Authorization: "Bearer test-token",
    Origin: APP_URL,
    "X-Request-ID": `req-emulate-${crypto.randomUUID()}`,
    ...extra,
  };
}

interface StoredTokenRow extends Record<string, unknown> {
  access_token: string;
  connection_status: string;
  id: string;
  platform: Platform;
  platform_user_id: string;
}

describe("API Worker PostgreSQL + emulate OAuth lifecycle across all 5 platforms", () => {
  beforeAll(async () => {
    harness = await startProviderEmulators({ appUrl: APP_URL });
    runtimeEnv = {
      ...harness.env,
      ALLOWED_ORIGINS: APP_URL,
      APP_URL,
      DB_AUTHENTICATED: { connectionString } as Hyperdrive,
      DB_SYSTEM: {
        connectionString: integrationDatabaseUrl(connectionString, "system"),
      } as Hyperdrive,
      ENVIRONMENT: "test",
      OAUTH_STATE: fakeOAuthStateNamespace(oauthStub),
      TOKEN_ENCRYPTION_KEY,
      VERSION: "1.0.0-target.0",
    } satisfies ApiRuntimeEnv;

    await systemTransaction((client) =>
      Effect.gen(function* () {
        yield* client.query("DELETE FROM platform_accounts WHERE brand_profile_id = $1", [
          brandProfileId,
        ]);
        yield* client.query("DELETE FROM brand_profiles WHERE id = $1", [brandProfileId]);
        yield* client.query(
          `INSERT INTO brand_profiles (id, org_id, name, color)
           VALUES ($1, $2, 'Emulate OAuth Brand', '#0f766e')`,
          [brandProfileId, alpha.organizationId],
        );
      }),
    );
  }, 30_000);

  afterAll(async () => {
    try {
      if (runtimeEnv) {
        await systemTransaction((client) =>
          Effect.gen(function* () {
            yield* client.query("DELETE FROM platform_accounts WHERE brand_profile_id = $1", [
              brandProfileId,
            ]);
            yield* client.query("DELETE FROM brand_profiles WHERE id = $1", [brandProfileId]);
          }),
        );
      }
    } finally {
      try {
        await harness?.close();
      } finally {
        if (runtimeEnv) {
          try {
            await authenticatedPoolFor(databaseOf(runtimeEnv)).end();
          } finally {
            await systemPoolFor(databaseOf(runtimeEnv)).end();
          }
        }
      }
    }
  });

  it.each(PLATFORM_IDS)(
    "connects, encrypts tokens in PostgreSQL, lists channels, and disconnects/revokes on %s",
    async (platform) => {
      const app = buildApp();
      const currentEnv = activeRuntimeEnv();

      // 1. Start OAuth flow and verify loopback override origin
      const connectResponse = await app.request(
        `/api/v1/platforms/${platform}/connect`,
        { headers: authHeaders() },
        currentEnv,
      );
      expect(connectResponse.status).toBe(200);
      const connectBody = await connectResponse.json<{ authorization_url: string }>();
      expect(new URL(connectBody.authorization_url).origin).toBe(activeHarness().urls[platform]);

      // 2. Approve consent on the live emulator and follow callback to Medias API
      const callbackUrl = await approveEmulatorOAuthConsent(connectBody.authorization_url);
      const callbackResponse = await app.request(
        `${callbackUrl.pathname}${callbackUrl.search}`,
        { headers: { "X-Request-ID": `req-cb-${crypto.randomUUID()}` } },
        currentEnv,
      );
      expect(callbackResponse.status).toBe(302);
      const selectionRedirect = new URL(callbackResponse.headers.get("Location")!);
      expect(selectionRedirect.pathname).toBe("/channels/connect");
      expect(selectionRedirect.searchParams.get("oauth")).toBe("select_account");
      const selectionId = selectionRedirect.searchParams.get("selection_id");
      expect(selectionId).toBeTruthy();

      // 3. Read staged candidates and confirm the first discovered channel
      const selectionResponse = await app.request(
        `/api/v1/oauth-selections/${encodeURIComponent(selectionId!)}`,
        { headers: authHeaders() },
        currentEnv,
      );
      expect(selectionResponse.status).toBe(200);
      const selectionBody = await selectionResponse.json<OAuthSelectionPublic>();
      expect(selectionBody.platform).toBe(platform);
      expect(selectionBody.accounts.length).toBeGreaterThan(0);
      const chosen = selectionBody.accounts[0]!;

      const confirmResponse = await app.request(
        `/api/v1/oauth-selections/${encodeURIComponent(selectionId!)}/confirm`,
        {
          body: JSON.stringify({
            account_id: chosen.id,
            brand_profile_id: brandProfileId,
          }),
          headers: authHeaders({
            "Content-Type": "application/json",
            "Idempotency-Key": `confirm-${platform}-${crypto.randomUUID()}`,
          }),
          method: "POST",
        },
        currentEnv,
      );
      expect(confirmResponse.status).toBe(204);

      // 4. Verify encrypted token persisted in PostgreSQL and decrypts to a valid token
      const storedRows = await systemTransaction((client) =>
        client.query<StoredTokenRow>(
          `SELECT id, platform, platform_user_id, access_token, connection_status
           FROM platform_accounts
           WHERE brand_profile_id = $1 AND platform = $2`,
          [brandProfileId, platform],
        ),
      );
      expect(storedRows.rows).toHaveLength(1);
      const stored = storedRows.rows[0]!;
      expect(stored.connection_status).toBe("connected");
      expect(stored.platform_user_id).toBe(chosen.id);
      expect(stored.access_token).toMatch(/^medias:v2:/);
      const decryptedAccessToken = await tokenCipherFor(currentEnv).decrypt(stored.access_token);
      expect(decryptedAccessToken.length).toBeGreaterThan(0);

      // 5. List connected channels through the authenticated HTTP API
      const listResponse = await app.request(
        `/api/v1/platforms?brand_profile_id=${brandProfileId}`,
        { headers: authHeaders() },
        currentEnv,
      );
      expect(listResponse.status).toBe(200);
      const listBody = await listResponse.json<{
        accounts: Array<{ connection_status: string; id: string; platform: Platform }>;
      }>();
      const listed = listBody.accounts.find((account) => account.id === stored.id);
      expect(listed).toBeDefined();
      expect(listed?.platform).toBe(platform);
      expect(["connected", "expiring"]).toContain(listed?.connection_status);

      // 6. Disconnect channel (and revoke remotely where supported)
      const disconnectResponse = await app.request(
        `/api/v1/platforms/${stored.id}`,
        {
          headers: authHeaders({
            "Idempotency-Key": `disconnect-${platform}-${crypto.randomUUID()}`,
          }),
          method: "DELETE",
        },
        currentEnv,
      );
      expect(disconnectResponse.status).toBe(204);

      const afterDisconnect = await systemTransaction((client) =>
        client.query<{ id: string }>("SELECT id FROM platform_accounts WHERE id = $1", [stored.id]),
      );
      expect(afterDisconnect.rows).toHaveLength(0);

      let revokedStatus: number | null = null;
      if (platform === "tiktok") {
        const revokedCheck = await fetch(
          `${activeHarness().urls.tiktok}/v2/user/info/?fields=open_id`,
          {
            headers: { Authorization: `Bearer ${decryptedAccessToken}` },
          },
        );
        revokedStatus = revokedCheck.status;
      }
      expect(revokedStatus).toBe(platform === "tiktok" ? 401 : null);
    },
  );
});
