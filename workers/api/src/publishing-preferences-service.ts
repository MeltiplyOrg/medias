import type { SessionClaims } from "@medias/auth";
import type { components } from "@medias/contracts/schema";
import { Effect } from "effect";

import { CoreApiError } from "./api-errors";
import { OutboundMail, type Database } from "./bindings";
import { isRfc3339 } from "./contract/fields";
import { type IdempotentResult } from "./core-types";
import type { ApiWorkerEnv } from "./env";
import { hashIdempotencyRequestEffect, idempotentMutation } from "./idempotency";
import type { PostServiceError } from "./post-types";
import {
  emailDeliveryAvailable,
  mapPreferences,
  preferencesError,
  validatedPreferences,
} from "./publishing-preferences-rules";
import { postgresPublishingPreferencesRepository } from "./repositories/postgres-publishing-preferences-repository";
import type { PublishingPreferencesRepositoryProvider } from "./repositories/publishing-preferences-repository";
import { requireSupportedTimezone } from "./repositories/tenant-repository";

type Schemas = components["schemas"];

type PublishingPreferencesUpdate = Schemas["PublishingPreferencesUpdate"];

export interface PublishingPreferencesApiService {
  get(
    env: ApiWorkerEnv,
    session: SessionClaims,
  ): Effect.Effect<Schemas["PublishingPreferences"], PostServiceError, Database | OutboundMail>;
  replace(
    env: ApiWorkerEnv,
    session: SessionClaims,
    input: PublishingPreferencesUpdate,
    idempotencyKey: string,
    expectedUpdatedAt?: string,
  ): Effect.Effect<
    IdempotentResult<Schemas["PublishingPreferences"]>,
    PostServiceError,
    Database | OutboundMail
  >;
}

function validVersionPrecondition(
  expectedUpdatedAt: string | undefined,
): expectedUpdatedAt is string {
  return expectedUpdatedAt !== undefined && isRfc3339(expectedUpdatedAt);
}

function versionPreconditionError(expectedUpdatedAt: string | undefined): CoreApiError {
  return expectedUpdatedAt === undefined
    ? new CoreApiError(400, "invalid_request", "The version precondition is required.")
    : new CoreApiError(400, "invalid_request", "The version precondition is invalid.");
}

export function createPublishingPreferencesApiService({
  repository = postgresPublishingPreferencesRepository,
}: {
  repository?: PublishingPreferencesRepositoryProvider;
} = {}): PublishingPreferencesApiService {
  return {
    get(env, session) {
      return Effect.flatMap(OutboundMail, (mail) =>
        repository(env).transaction(session, (tx) =>
          Effect.map(tx.preferences, (row) =>
            mapPreferences(row, emailDeliveryAvailable(env, mail)),
          ),
        ),
      );
    },

    replace(env, session, input, idempotencyKey, expectedUpdatedAt) {
      return Effect.gen(function* () {
        if (!validVersionPrecondition(expectedUpdatedAt)) {
          return yield* Effect.fail(versionPreconditionError(expectedUpdatedAt));
        }
        const mail = yield* OutboundMail;
        const requestHash = yield* hashIdempotencyRequestEffect(
          JSON.stringify({ expectedUpdatedAt, input }),
        );
        return yield* repository(env).transaction(session, (tx) =>
          Effect.gen(function* () {
            const organizationId = yield* tx.activeOrganizationId;
            if ((yield* tx.activeRole) !== "admin") {
              return yield* Effect.fail(
                new CoreApiError(
                  403,
                  "workspace_admin_required",
                  "Only Workspace Admins can change publishing preferences.",
                ),
              );
            }
            return yield* idempotentMutation<Schemas["PublishingPreferences"], PostServiceError>(
              tx,
              organizationId,
              "publishing-preferences",
              idempotencyKey,
              requestHash,
              200,
              () =>
                Effect.gen(function* () {
                  if (input.timezone !== null) {
                    yield* requireSupportedTimezone(tx, input.timezone);
                  }
                  const emailAvailable = emailDeliveryAvailable(env, mail);
                  const validated = yield* Effect.try({
                    catch: preferencesError,
                    try: () => validatedPreferences(input, emailAvailable),
                  });
                  const saved = yield* tx.savePreferences(
                    organizationId,
                    {
                      ...validated,
                      timezone: input.timezone,
                    },
                    expectedUpdatedAt,
                  );
                  if (!saved) {
                    return yield* Effect.fail(
                      new CoreApiError(
                        409,
                        "version_conflict",
                        "Publishing preferences changed in another session. Reload the latest version before saving.",
                      ),
                    );
                  }
                  return mapPreferences(saved, emailAvailable);
                }),
            );
          }),
        );
      });
    },
  };
}
