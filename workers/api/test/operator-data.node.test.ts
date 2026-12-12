import type { EffectTransactionClient } from "@meltiply/database";
import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { workspacePartsEffectMany } from "../src/operator-workspace-parts";

const orgIds = Array.from(
  { length: 5 },
  (_, index) => `00000000-0000-4000-8000-00000000000${index}`,
);

describe("workspacePartsEffectMany", () => {
  it("loads five workspaces with a constant six-query batch", async () => {
    let calls = 0;
    const query: EffectTransactionClient["query"] = <Row extends Record<string, unknown>>(
      _sql: string,
    ) => {
      calls += 1;
      return Effect.succeed({
        command: "SELECT",
        fields: [],
        oid: 0,
        rowCount: 0,
        rows: [] as Row[],
      });
    };
    const client: EffectTransactionClient = { query };

    const parts = await Effect.runPromise(workspacePartsEffectMany(client, orgIds));

    expect(calls).toBe(6);
    expect(parts.size).toBe(5);
    for (const orgId of orgIds) {
      expect(parts.get(orgId)).toMatchObject({
        channels: [],
        failed: [],
        record: { planTier: "free", status: "active" },
        usage: { connectedAccounts: 0, dailyPublishes: 0, storageBytes: 0 },
      });
    }
  });

  it("groups batch rows by workspace", async () => {
    const firstOrgId = orgIds[0]!;
    const secondOrgId = orgIds[1]!;
    const query: EffectTransactionClient["query"] = <Row extends Record<string, unknown>>(
      sql: string,
    ) => {
      let rows: Record<string, string>[] = [];
      if (sql.includes("connection_status")) {
        rows = [
          {
            connection_status: "connected",
            org_id: secondOrgId,
            platform: "threads",
            platform_user_id: "threads-user",
            username: "beta.handle",
          },
        ];
      } else if (sql.includes("row_number() OVER")) {
        rows = [
          {
            created_at: "2026-01-02T03:04:05Z",
            failure_code: "provider_error",
            id: "distribution-1",
            org_id: secondOrgId,
            platform: "threads",
          },
        ];
      } else if (sql.includes("FROM platform_accounts")) {
        rows = [{ count: "2", org_id: secondOrgId }];
      } else if (sql.includes("FROM distributions")) {
        rows = [{ count: "3", org_id: secondOrgId }];
      } else if (sql.includes("unnest")) {
        rows = [{ org_id: secondOrgId, storage_bytes: "99" }];
      }
      return Effect.succeed({
        command: "SELECT",
        fields: [],
        oid: 0,
        rowCount: rows.length,
        rows: rows as Row[],
      });
    };

    const parts = await Effect.runPromise(workspacePartsEffectMany({ query }, orgIds.slice(0, 2)));

    expect(parts.get(firstOrgId)).toMatchObject({
      channels: [],
      failed: [],
      usage: { connectedAccounts: 0, dailyPublishes: 0, storageBytes: 0 },
    });
    expect(parts.get(secondOrgId)).toMatchObject({
      channels: [
        {
          connection_status: "connected",
          handle: "beta.handle",
          platform: "threads",
          platform_user_id: "threads-user",
        },
      ],
      failed: [
        {
          created_at: "2026-01-02T03:04:05.000Z",
          failure_code: "provider_error",
          id: "distribution-1",
          platform: "threads",
        },
      ],
      usage: { connectedAccounts: 2, dailyPublishes: 3, storageBytes: 99 },
    });
  });
});
