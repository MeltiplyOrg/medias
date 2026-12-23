import { Effect } from "effect";
import { PLATFORM_IDS } from "@medias/domain";
import { createTraceId, elapsedMilliseconds, errorDiagnostic, log } from "@medias/observability";
import {
  cachedProviderRegistryFromEnvironment,
  type ProviderAccountAnalytics,
  type ProviderRegistry,
  type ProviderRequestContext,
  type ProviderService,
} from "@medias/providers";

import {
  activityPlatform,
  automationErrorFields,
  recordActivitySpan,
  withActivityLogScope,
} from "./activity-logs";
import { classifyJobError, type AutomationJobError } from "./effect/index";
import type { AutomationEnv } from "./env";
import { decryptStoredToken } from "./provider-credentials";
import { executeProviderAccountAnalyticsEffect } from "./provider-sync-provider";
import {
  createPostgresAccountAnalyticsRepository,
  type AccountAnalyticsCandidate,
  type AccountAnalyticsRepository,
} from "./repositories/account-analytics-repository";

export interface AccountAnalyticsSweepResult {
  failed: number;
  recorded: number;
  scanned: number;
}

interface AccountAnalyticsSpanValues {
  errorCode?: string | null;
  errorMessage?: string | null;
  retryable?: boolean | null;
  status: "failed" | "retrying" | "succeeded" | "skipped";
}

type AccountAnalyticsOutcome = "failed" | "recorded" | "skipped";

const sweepBatchSize = 25;
const sweepIntervalHours = 6;

function recordAccountAnalyticsSpan(
  row: AccountAnalyticsCandidate,
  startedAt: number,
  values: AccountAnalyticsSpanValues,
): Effect.Effect<void> {
  return recordActivitySpan({
    action: "account_analytics.sync",
    attempt: 1,
    brandProfileId: row.brand_profile_id ?? null,
    category: "analytics",
    durationMs: elapsedMilliseconds(startedAt),
    errorCode: values.errorCode ?? null,
    errorMessage: values.errorMessage ?? null,
    orgId: row.org_id,
    platform: activityPlatform(row.platform),
    platformAccountId: row.id,
    retryable: values.retryable ?? null,
    status: values.status,
  });
}

function logAccountAnalyticsFailure(
  env: AutomationEnv,
  row: AccountAnalyticsCandidate,
  cause: unknown,
): void {
  log(
    "warn",
    {
      environment: env.ENVIRONMENT,
      job_id: row.id,
      service: "automation",
      trace_id: row.id,
      version: env.VERSION,
    },
    {
      ...errorDiagnostic(cause),
      event: "account_analytics_failed",
      job: "account_analytics_sweep",
      outcome: "failed",
      platform: row.platform,
      platform_account_id: row.id,
      retry_class: "none",
    },
  );
}

function processAccountAnalyticsRow(
  env: AutomationEnv,
  row: AccountAnalyticsCandidate,
  registry: ProviderRegistry,
  repository: AccountAnalyticsRepository,
  decryptToken: (storedToken: string) => Promise<string>,
): Effect.Effect<AccountAnalyticsOutcome, never, ProviderService> {
  const startedAt = performance.now();
  const record = (values: AccountAnalyticsSpanValues) =>
    recordAccountAnalyticsSpan(row, startedAt, values);
  return Effect.gen(function* () {
    if (!row.access_token) {
      yield* record({ errorCode: "provider_account_token_missing", status: "failed" });
      return "failed" as const;
    }
    const adapter = registry.get(row.platform);
    if (!adapter?.getAccountAnalytics) {
      yield* record({ status: "skipped" });
      return "skipped" as const;
    }
    const context: ProviderRequestContext = {
      operationId: `account-analytics:${row.id}:${Date.now()}`,
      requestId: `account-analytics:${row.id}`,
    };
    const execution = yield* executeProviderAccountAnalyticsEffect(
      registry,
      context,
      {
        connectionStatus: row.connection_status,
        platform: row.platform,
        providerAccountId: row.platform_user_id,
        storedAccessToken: row.access_token,
        tokenExpiresAt: row.token_expires_at === null ? null : new Date(row.token_expires_at),
      },
      { decryptToken },
    );
    if (execution.outcome === "failure") {
      yield* record({
        errorCode: execution.failure.code,
        errorMessage: execution.failure.message,
        retryable: execution.failure.retryable,
        status: execution.failure.retryable ? "retrying" : "failed",
      });
      return "failed" as const;
    }
    const account: ProviderAccountAnalytics = execution.account;
    yield* repository.recordSnapshot({
      capturedAt: account.recordedAt,
      followers: account.followers,
      following: account.following ?? null,
      orgId: row.org_id,
      platformAccountId: row.id,
      posts: account.posts ?? null,
    });
    yield* record({ status: "succeeded" });
    return "recorded" as const;
  }).pipe(
    Effect.catch((cause) =>
      Effect.gen(function* () {
        logAccountAnalyticsFailure(env, row, cause);
        const fields = automationErrorFields(cause);
        yield* record({
          errorCode: fields.errorCode ?? "account_analytics_failed",
          errorMessage: fields.errorMessage ?? "Account analytics sync failed.",
          retryable: fields.retryable,
          status: "failed",
        });
        return "failed" as const;
      }),
    ),
  );
}

export function sweepAccountAnalytics(
  env: AutomationEnv,
  dependencies: {
    providerRegistry?: ProviderRegistry;
    repository?: AccountAnalyticsRepository;
  } = {},
): Effect.Effect<AccountAnalyticsSweepResult, AutomationJobError, ProviderService> {
  return withActivityLogScope(
    env,
    {
      orgId: null,
      traceId: createTraceId(),
      requestId: null,
      parentSpanId: null,
      attempt: 1,
    },
    Effect.gen(function* () {
      const registry = dependencies.providerRegistry ?? cachedProviderRegistryFromEnvironment(env);
      const repository = dependencies.repository ?? createPostgresAccountAnalyticsRepository(env);
      const decryptToken = decryptStoredToken(env);
      const platforms = PLATFORM_IDS.filter(
        (platform) => registry.get(platform)?.getAccountAnalytics,
      );
      if (platforms.length === 0) return { failed: 0, recorded: 0, scanned: 0 };
      const rows = yield* repository.claimCandidates(sweepIntervalHours, sweepBatchSize, platforms);
      const results = yield* Effect.forEach(
        rows,
        (row) => processAccountAnalyticsRow(env, row, registry, repository, decryptToken),
        { concurrency: 4 },
      );
      return {
        failed: results.filter((result) => result === "failed").length,
        recorded: results.filter((result) => result === "recorded").length,
        scanned: rows.length,
      };
    }),
  ).pipe(Effect.mapError(classifyJobError));
}
