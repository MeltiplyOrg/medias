import type { EffectTransactionClient } from "@meltiply/database";
import { Effect } from "effect";

import type { PreferenceRow } from "../publishing-preferences-rules";
import { postgresTenantRepository } from "./postgres-tenant-repository";
import type { PublishingPreferencesQueries } from "./publishing-preferences-repository";

function publishingPreferencesQueries(
  client: EffectTransactionClient,
): PublishingPreferencesQueries {
  return {
    preferences: client
      .query<PreferenceRow>(
        `SELECT timezone, signature_templates, notification_preferences,
                to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
               FROM publishing_preferences WHERE org_id = public.auth_active_org_id()`,
      )
      .pipe(Effect.map((result) => result.rows[0])),
    savePreferences: (organizationId, preferences, expectedUpdatedAt) => {
      const values = [
        organizationId,
        preferences.timezone,
        JSON.stringify(preferences.signatures),
        JSON.stringify(preferences.notifications),
      ];
      return client
        .query<PreferenceRow>(
          `INSERT INTO publishing_preferences
                   (org_id, timezone, signature_templates, notification_preferences)
                 VALUES ($1, $2, $3::jsonb, $4::jsonb)
                 ON CONFLICT (org_id) DO UPDATE SET
                   timezone = EXCLUDED.timezone,
                   signature_templates = EXCLUDED.signature_templates,
                   notification_preferences = EXCLUDED.notification_preferences,
                   updated_at = now()
                 WHERE publishing_preferences.updated_at = $5::timestamptz
                 RETURNING timezone, signature_templates, notification_preferences,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at`,
          [...values, expectedUpdatedAt],
        )
        .pipe(Effect.map((result) => result.rows[0]));
    },
  };
}

export const postgresPublishingPreferencesRepository = postgresTenantRepository(
  publishingPreferencesQueries,
);
