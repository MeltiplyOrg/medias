import { Cause, Effect, Exit, Predicate } from "effect";
import { elapsedMilliseconds } from "@medias/observability";
import { isPlatform } from "@medias/domain";
import {
  cachedProviderRegistryFromEnvironment,
  revokeEffect,
  type ProviderAdapterError,
  type ProviderRegistry,
} from "@medias/providers";

import {
  activityPlatform,
  automationErrorFields,
  outboxActivityCorrelation,
  recordActivitySpan,
  withActivityLogScope,
} from "./activity-logs";
import { RetryableJobError, TerminalJobError, type AutomationJobError } from "./effect/index";
import type { AutomationEnv } from "./env";
import type { OutboxMessage } from "./messages";
import { decryptStoredToken } from "./provider-credentials";

export interface ChannelRevocationDependencies {
  decryptToken?: (storedToken: string) => Promise<string>;
  providerRegistry?: ProviderRegistry;
}

function revokeChannelEffect(
  env: AutomationEnv,
  message: OutboxMessage,
  dependencies: ChannelRevocationDependencies,
): Effect.Effect<"processed" | "skipped", AutomationJobError> {
  return Effect.gen(function* () {
    const platform = message.payload.platform;
    const accessToken = message.payload.access_token;
    if (!Predicate.isString(platform) || !Predicate.isString(accessToken)) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "channel_revocation_payload_invalid",
          message: "channel revocation message is missing its platform or access token",
        }),
      );
    }
    if (!isPlatform(platform)) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "channel_revocation_payload_invalid",
          message: `channel revocation platform is unsupported: ${platform}`,
        }),
      );
    }
    const registry = dependencies.providerRegistry ?? cachedProviderRegistryFromEnvironment(env);
    const adapter = registry.get(platform);
    if (!adapter) {
      return yield* Effect.fail(
        new RetryableJobError({
          cause: "provider_not_configured",
          message: `no provider adapter is configured for ${platform}`,
        }),
      );
    }
    if (!adapter.revoke) return "skipped" as const;
    const decryptToken = dependencies.decryptToken ?? decryptStoredToken(env);
    const plaintext = yield* Effect.tryPromise({
      catch: () =>
        new RetryableJobError({
          cause: "token_decryption_failed",
          message: "channel credential could not be decrypted",
        }),
      try: () => decryptToken(accessToken),
    });
    return yield* revokeEffect(adapter, plaintext).pipe(
      Effect.mapError(
        (error: ProviderAdapterError) =>
          new RetryableJobError({
            cause: error.name,
            message: `${error.failure.code}: ${error.message}`,
          }),
      ),
      Effect.as("processed" as const),
    );
  });
}

function channelTargetDetails(input: {
  readonly brandProfileId: string | null;
  readonly platform: ReturnType<typeof activityPlatform>;
  readonly platformAccountId: string | null;
}) {
  return {
    ...(input.platformAccountId ? { target_platform_account_id: input.platformAccountId } : {}),
    ...(input.platform ? { target_platform: input.platform } : {}),
    ...(input.brandProfileId ? { target_brand_profile_id: input.brandProfileId } : {}),
  };
}

export function processChannelRevocationMessage(
  env: AutomationEnv,
  message: OutboxMessage,
  dependencies: ChannelRevocationDependencies = {},
): Effect.Effect<"processed" | "skipped", AutomationJobError> {
  return withActivityLogScope(
    env,
    outboxActivityCorrelation(message),
    Effect.gen(function* () {
      const startedAt = performance.now();
      const rawBrandProfileId = message.payload.brand_profile_id;
      const rawPlatformAccountId = message.payload.platform_account_id;
      const rawPlatform = message.payload.platform;
      const brandProfileId = Predicate.isString(rawBrandProfileId) ? rawBrandProfileId : null;
      const platformAccountId = Predicate.isString(rawPlatformAccountId)
        ? rawPlatformAccountId
        : null;
      const platform = activityPlatform(Predicate.isString(rawPlatform) ? rawPlatform : null);
      const details = channelTargetDetails({ brandProfileId, platform, platformAccountId });
      const exit = yield* Effect.exit(revokeChannelEffect(env, message, dependencies));
      if (Exit.isSuccess(exit)) {
        yield* recordActivitySpan({
          action: "channel.revoke",
          attempt: message.attempt ?? 1,
          brandProfileId,
          category: "channel",
          details,
          durationMs: elapsedMilliseconds(startedAt),
          orgId: message.organization_id,
          platform,
          platformAccountId,
          status: exit.value === "skipped" ? "skipped" : "succeeded",
        });
        return exit.value;
      }
      const failure = Cause.squash(exit.cause);
      const fields = automationErrorFields(failure);
      yield* recordActivitySpan({
        action: "channel.revoke",
        attempt: message.attempt ?? 1,
        brandProfileId,
        category: "channel",
        details,
        durationMs: elapsedMilliseconds(startedAt),
        errorCode: fields.errorCode ?? "channel_revocation_failed",
        errorMessage: fields.errorMessage ?? "Channel revocation failed.",
        orgId: message.organization_id,
        platform,
        platformAccountId,
        retryable: fields.retryable,
        status: fields.retryable === true ? "retrying" : "failed",
      });
      return yield* Effect.failCause(exit.cause);
    }),
  );
}
