import type { DatabaseError } from "@medias/domain";
import { Effect } from "effect";

import type { EffectTransactionClient } from "./index";

export interface NotificationOutboxCorrelationInput {
  readonly aggregateIds: readonly string[];
  readonly orgId: string;
  readonly requestId?: string | null;
  readonly traceparent?: string | null;
}

function boundedCorrelationValue(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 512);
}

/**
 * Merge API request correlation into notification outbox rows inserted by a database trigger
 * during the current transaction. Rows from earlier transactions keep their original payload.
 */
export function correlateNotificationOutboxEffect(
  client: EffectTransactionClient,
  input: NotificationOutboxCorrelationInput,
): Effect.Effect<number, DatabaseError> {
  const requestId = boundedCorrelationValue(input.requestId);
  const traceparent = boundedCorrelationValue(input.traceparent);
  if (input.aggregateIds.length === 0 || (requestId === null && traceparent === null)) {
    return Effect.succeed(0);
  }
  return client
    .query(
      `UPDATE outbox_events
          SET payload = payload || jsonb_strip_nulls(jsonb_build_object(
                'request_id', $3::text,
                'traceparent', $4::text
              )),
              updated_at = now()
        WHERE org_id = $1::uuid
          AND topic = 'notification.delivery.requested'
          AND aggregate_id = ANY($2::uuid[])
          AND xmin = pg_current_xact_id()::xid`,
      [input.orgId, input.aggregateIds, requestId, traceparent],
    )
    .pipe(Effect.map((result) => result.rowCount ?? 0));
}
