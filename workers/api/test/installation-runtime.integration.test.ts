import type { JwtIdentity } from "@meltiply/auth";
import { describe, expect, it } from "vite-plus/test";

import { integrationDatabaseUrl } from "../../../scripts/lib/integration-database";
import { resolveActor } from "../src/actor-resolution";
import { createApiApp } from "../src/app";
import type { ApiRuntimeEnv, SelfhostRuntimeOperations } from "../src/bindings";
import { databaseOf, runnerFor } from "../test-support/bindings";
import { withSystemTransactionEffect } from "../src/database";

const connectionString = process.env.MELTIPLY_DATABASE_TEST_URL;
if (!connectionString) throw new Error("MELTIPLY_DATABASE_TEST_URL is required");

const baseEnv = {
  ALLOWED_ORIGINS: "http://localhost:3000",
  APP_URL: "http://localhost:3000",
  DB_AUTHENTICATED: { connectionString } as Hyperdrive,
  DB_SYSTEM: {
    connectionString: integrationDatabaseUrl(connectionString, "system"),
  } as Hyperdrive,
  ENVIRONMENT: "test",
  VERSION: "1.0.0-target.0",
} satisfies ApiRuntimeEnv;
const runBound = runnerFor(baseEnv);

const identities = {
  editor: {
    email: "gamma@meltiply.local",
    emailVerified: true,
    name: "Gamma Editor",
    subject: "auth_user_local_gamma",
  },
  owner: {
    email: "alpha@meltiply.local",
    emailVerified: true,
    name: "Alpha Creator",
    subject: "auth_user_local_alpha",
  },
} satisfies Record<string, JwtIdentity>;

function harness(runtime: SelfhostRuntimeOperations) {
  const env = { ...baseEnv, SELFHOST_RUNTIME: runtime };
  const app = createApiApp({
    resolveActor: (environment, identity, request) =>
      resolveActor(
        databaseOf(environment),
        identity,
        request,
        "installation-runtime-test",
        environment,
      ),
    verifyJwtToken: async (_environment, token) => identities[token === "editor" ? token : "owner"],
  });
  const replay = (path: string, key: string | null, as: "editor" | "owner" = "owner") =>
    app.request(
      path,
      {
        headers: {
          Authorization: `Bearer ${as}`,
          Origin: "http://localhost:3000",
          ...(key === null ? {} : { "Idempotency-Key": key }),
        },
        method: "POST",
      },
      env,
    );
  return { replay };
}

async function errorCode(response: Response): Promise<string> {
  const body = await response.json<{ error?: { code?: string } }>();
  return body.error?.code ?? "";
}

async function auditEntries(targetId: string) {
  return runBound(
    withSystemTransactionEffect((client) =>
      client.query<{
        action: string;
        actor_email: string;
        after_state: unknown;
        target_id: string;
        target_type: string;
      }>(
        `SELECT action, actor_email, target_type, target_id, after_state
         FROM workspace_audit_entries
         WHERE action = 'runtime.dead_letter_replayed' AND target_id = $1`,
        [targetId],
      ),
    ),
  ).then((result) => result.rows);
}

describe("installation runtime routes", () => {
  it("replays idempotently once, writes an audit entry, and refuses non-owners", async () => {
    const jobId = crypto.randomUUID();
    const key = `runtime-replay-${crypto.randomUUID()}`;
    const path = `/api/v1/installation/runtime/dead-letters/publishing-dlq/${jobId}/replay`;
    const calls: string[][] = [];
    const runtime: SelfhostRuntimeOperations = {
      replayDeadLetter: async (queue, id, idempotencyKey) => {
        calls.push([queue, id, idempotencyKey]);
        return { replayed: calls.length === 1 ? 1 : 0 };
      },
      status: async () => {
        throw new Error("unused");
      },
    };
    const { replay } = harness(runtime);

    const first = await replay(path, key);
    const repeated = await replay(path, key);
    expect([first.status, await first.json()]).toEqual([200, { replayed: 1 }]);
    expect([repeated.status, await repeated.json()]).toEqual([200, { replayed: 1 }]);
    expect(repeated.headers.get("Idempotency-Replayed")).toBe("true");
    expect(calls).toEqual([["publishing-dlq", jobId, key]]);

    const entries = await auditEntries(jobId);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      action: "runtime.dead_letter_replayed",
      actor_email: "alpha@meltiply.local",
      after_state: { queue: "publishing-dlq", status: "replayed" },
      target_id: jobId,
      target_type: "runtime_dead_letter",
    });

    const nonOwner = await replay(path, `runtime-replay-${crypto.randomUUID()}`, "editor");
    expect(nonOwner.status).toBe(403);
    expect(await errorCode(nonOwner)).toBe("installation_owner_required");
    expect(calls).toHaveLength(1);
  });

  it("requires the idempotency header before runtime access", async () => {
    let calls = 0;
    const runtime: SelfhostRuntimeOperations = {
      replayDeadLetter: async () => {
        calls += 1;
        return { replayed: 1 };
      },
      status: async () => {
        throw new Error("unused");
      },
    };
    const { replay } = harness(runtime);
    const response = await replay(
      `/api/v1/installation/runtime/dead-letters/publishing-dlq/${crypto.randomUUID()}/replay`,
      null,
    );
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe("idempotency_key_required");
    expect(calls).toBe(0);
  });
});
