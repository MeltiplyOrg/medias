import type { EffectTransactionClient } from "@medias/database";
import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { armDistributionReconcile, armOutboxCommand } from "../src/outbox-commands";

const orgId = "00000000-0000-4000-8000-000000000001";
const distributionId = "00000000-0000-4000-8000-000000000301";
const requestId = "request-outbox-correlation-1";
const traceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

function captureClient() {
  const queries: Array<{ readonly text: string; readonly values: readonly unknown[] }> = [];
  const client: EffectTransactionClient = {
    query: (text, values) => {
      queries.push({ text, values: values ?? [] });
      return Effect.succeed({ command: "UPDATE", fields: [], oid: 0, rowCount: 1, rows: [] });
    },
  };
  return { client, queries };
}

describe("outbox command correlation", () => {
  it("stores request_id and traceparent on re-armed reconciliation commands", async () => {
    const { client, queries } = captureClient();
    await Effect.runPromise(
      armDistributionReconcile(client, {
        completedAttempts: 2,
        distributionId,
        orgId,
        requestId,
        traceparent,
      }),
    );

    expect(queries).toHaveLength(1);
    expect(JSON.parse(String(queries[0]?.values[5]))).toEqual({
      distribution_id: distributionId,
      request_id: requestId,
      traceparent,
      version: 1,
    });
  });

  it("stores request_id and traceparent on re-armed publish commands", async () => {
    const { client, queries } = captureClient();
    await Effect.runPromise(
      armOutboxCommand(client, {
        aggregateId: distributionId,
        aggregateType: "distribution",
        dedupeKey: `distribution:${distributionId}:rate-limit-park:event-1`,
        onConflict: "nothing",
        orgId,
        payload: { distribution_id: distributionId, version: 1 },
        requestId,
        topic: "distribution.publish.requested",
        traceparent,
      }),
    );

    expect(queries).toHaveLength(1);
    expect(JSON.parse(String(queries[0]?.values[5]))).toEqual({
      distribution_id: distributionId,
      request_id: requestId,
      traceparent,
      version: 1,
    });
  });
});
