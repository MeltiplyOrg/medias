import type { EffectTransactionClient } from "@meltiply/database";
import {
  loadWorkspaceEntitlementOrDefault,
  loadWorkspaceEntitlementsOrDefault,
} from "@meltiply/database/entitlements";
import { isoDateTime, type WorkspaceEntitlementRecord } from "@meltiply/domain";
import { Effect } from "effect";

import {
  loadEntitlementUsageEffect,
  loadEntitlementUsageEffectMany,
  type EntitlementUsage,
} from "./entitlements";

const FAILED_DISTRIBUTION_LIMIT = 10;

interface ChannelRow extends Record<string, unknown> {
  connection_status: string;
  platform: string;
  platform_user_id: string;
  username: string | null;
}

interface FailedRow extends Record<string, unknown> {
  created_at: Date | string;
  failure_code: string | null;
  id: string;
  platform: string;
}

function channelsEffect(client: EffectTransactionClient, orgId: string) {
  return client
    .query<ChannelRow>(
      `SELECT platform, username, platform_user_id, connection_status
       FROM platform_accounts
       WHERE org_id = $1 AND revoked_at IS NULL
       ORDER BY platform ASC, username ASC, platform_user_id ASC`,
      [orgId],
    )
    .pipe(
      Effect.map((result) =>
        result.rows.map((row) => ({
          connection_status: row.connection_status,
          handle: row.username,
          platform: row.platform,
          platform_user_id: row.platform_user_id,
        })),
      ),
    );
}

function failedEffect(client: EffectTransactionClient, orgId: string) {
  return client
    .query<FailedRow>(
      `SELECT id, platform, failure_code, created_at
       FROM distributions
       WHERE org_id = $1 AND status = 'failed'
       ORDER BY created_at DESC, id DESC
       LIMIT $2`,
      [orgId, FAILED_DISTRIBUTION_LIMIT],
    )
    .pipe(
      Effect.map((result) =>
        result.rows.map((row) => ({
          created_at: isoDateTime(row.created_at),
          failure_code: row.failure_code,
          id: row.id,
          platform: row.platform,
        })),
      ),
    );
}

interface MappedChannel {
  connection_status: string;
  handle: string | null;
  platform: string;
  platform_user_id: string;
}

interface MappedFailure {
  created_at: string;
  failure_code: string | null;
  id: string;
  platform: string;
}

function channelsEffectMany(client: EffectTransactionClient, orgIds: readonly string[]) {
  if (orgIds.length === 0) return Effect.succeed(new Map<string, MappedChannel[]>());
  return client
    .query<ChannelRow & { org_id: string }>(
      `SELECT org_id, platform, username, platform_user_id, connection_status
       FROM platform_accounts
       WHERE org_id = ANY($1::uuid[]) AND revoked_at IS NULL
       ORDER BY org_id ASC, platform ASC, username ASC, platform_user_id ASC`,
      [orgIds],
    )
    .pipe(
      Effect.map((result) => {
        const grouped = new Map<string, MappedChannel[]>(orgIds.map((orgId) => [orgId, []]));
        for (const row of result.rows) {
          grouped.get(row.org_id)?.push({
            connection_status: row.connection_status,
            handle: row.username,
            platform: row.platform,
            platform_user_id: row.platform_user_id,
          });
        }
        return grouped;
      }),
    );
}

function failedEffectMany(client: EffectTransactionClient, orgIds: readonly string[]) {
  if (orgIds.length === 0) return Effect.succeed(new Map<string, MappedFailure[]>());
  return client
    .query<FailedRow & { org_id: string }>(
      `SELECT org_id, id, platform, failure_code, created_at
       FROM (
         SELECT org_id, id, platform, failure_code, created_at,
                row_number() OVER (
                  PARTITION BY org_id ORDER BY created_at DESC, id DESC
                ) AS recent_rank
         FROM distributions
         WHERE org_id = ANY($1::uuid[]) AND status = 'failed'
       ) ranked
       WHERE recent_rank <= $2
       ORDER BY org_id ASC, created_at DESC, id DESC`,
      [orgIds, FAILED_DISTRIBUTION_LIMIT],
    )
    .pipe(
      Effect.map((result) => {
        const grouped = new Map<string, MappedFailure[]>(orgIds.map((orgId) => [orgId, []]));
        for (const row of result.rows) {
          grouped.get(row.org_id)?.push({
            created_at: isoDateTime(row.created_at),
            failure_code: row.failure_code,
            id: row.id,
            platform: row.platform,
          });
        }
        return grouped;
      }),
    );
}

function requiredMapping<T>(map: ReadonlyMap<string, T>, orgId: string): T {
  const value = map.get(orgId);
  if (value === undefined) throw new TypeError("Missing workspace parts mapping");
  return value;
}

export function workspacePartsEffectMany(
  client: EffectTransactionClient,
  orgIds: readonly string[],
) {
  if (orgIds.length === 0) {
    return Effect.succeed(
      new Map<
        string,
        {
          channels: MappedChannel[];
          failed: MappedFailure[];
          record: WorkspaceEntitlementRecord;
          usage: EntitlementUsage;
        }
      >(),
    );
  }
  return Effect.gen(function* () {
    const [records, usages, channels, failed] = yield* Effect.all([
      loadWorkspaceEntitlementsOrDefault(client, orgIds),
      loadEntitlementUsageEffectMany(client, orgIds),
      channelsEffectMany(client, orgIds),
      failedEffectMany(client, orgIds),
    ]);
    return new Map(
      orgIds.map((orgId) => [
        orgId,
        {
          channels: channels.get(orgId) ?? [],
          failed: failed.get(orgId) ?? [],
          record: requiredMapping(records, orgId),
          usage: requiredMapping(usages, orgId),
        },
      ]),
    );
  });
}

export function workspacePartsEffect(client: EffectTransactionClient, orgId: string) {
  return Effect.gen(function* () {
    const record = yield* loadWorkspaceEntitlementOrDefault(client, orgId);
    const usage = yield* loadEntitlementUsageEffect(client, orgId);
    const channels = yield* channelsEffect(client, orgId);
    const failed = yield* failedEffect(client, orgId);
    return { channels, failed, record, usage };
  });
}
