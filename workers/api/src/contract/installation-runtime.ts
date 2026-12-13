import { isUuid } from "@meltiply/domain";
import { z } from "zod";

import { defineMutation, defineQuery, noInput } from "./operation";

const runtimeTimestamp = z.string().nullable().meta({ format: "date-time" });
const queueNameRule = "queue must use lowercase letters, numbers, and hyphens.";
const queueName = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, queueNameRule);
const RuntimeQueueStatus = z
  .strictObject({
    backlog_count: z.int().min(0),
    dead_letter: z.boolean(),
    delayed_count: z.int().min(0),
    name: queueName,
    oldest_message_at: runtimeTimestamp,
  })
  .meta({ id: "RuntimeQueueStatus" });
const RuntimeDeadLetterStatus = z
  .strictObject({
    attempts: z.int().min(0),
    created_at: runtimeTimestamp,
    id: z.string().meta({ format: "uuid" }),
    queue: queueName,
  })
  .meta({ id: "RuntimeDeadLetterStatus" });
const RuntimeScheduleStatus = z
  .strictObject({
    delivered_at: runtimeTimestamp,
    name: queueName,
    outcome: z.string(),
    scheduled_at: runtimeTimestamp,
  })
  .meta({ id: "RuntimeScheduleStatus" });
const RuntimeStatus = z
  .strictObject({
    available: z.boolean(),
    checked_at: z.string().meta({ format: "date-time" }),
    dead_letters: z.array(RuntimeDeadLetterStatus).optional(),
    dispatcher: z
      .strictObject({
        last_error_at: runtimeTimestamp,
        last_run_at: runtimeTimestamp,
        status: z.string(),
      })
      .optional(),
    mail: z.strictObject({ configured: z.boolean() }).optional(),
    processor: z
      .strictObject({ checked_at: z.string().meta({ format: "date-time" }), status: z.string() })
      .optional(),
    queues: z.array(RuntimeQueueStatus).optional(),
    schedules: z.array(RuntimeScheduleStatus).optional(),
  })
  .meta({ id: "RuntimeStatus" });
const RuntimeReplayResponse = z
  .strictObject({ replayed: z.literal(1) })
  .meta({ id: "RuntimeReplayResponse" });
const runtimeDeadLetterParams = z.object({
  queue: queueName.meta({ description: "Dead-letter queue that holds the selected job." }),
  job_id: z.string().refine(isUuid, "job_id must be a valid UUID.").meta({ format: "uuid" }),
});

export const getInstallationRuntime = defineQuery({
  method: "get",
  path: "/installation/runtime",
  operationId: "getInstallationRuntime",
  summary: "Read self-host runtime operations status",
  description:
    "Returns queue backlog counts, dead-letter counts and identifiers, processor and\ndispatcher statuses, cron delivery timestamps, and mail configuration state for a\nself-hosted installation. Job payloads, recipient addresses, tokens, and secrets are\nnever exposed. Installation Owner only.\n",
  params: noInput,
  query: noInput,
  status: 200,
  success: { description: "Runtime operations status.", schema: RuntimeStatus },
  noStore: "private",
  errors: [401, 403],
});

export const replayInstallationDeadLetter = defineMutation({
  method: "post",
  path: "/installation/runtime/dead-letters/{queue}/{job_id}/replay",
  operationId: "replayInstallationDeadLetter",
  summary: "Replay a self-host dead-letter item",
  description:
    "Moves one selected dead-letter job back to its source infrastructure queue. The\nstandard Idempotency-Key is required, replaying the same job is safe to repeat, and\nsuccessful replays are written to the workspace audit log. Installation Owner only.\n",
  params: runtimeDeadLetterParams,
  body: noInput,
  status: 200,
  success: { description: "Replayed dead-letter count.", schema: RuntimeReplayResponse },
  noStore: "private",
  errors: [400, 401, 403, 404, 409, 503],
});
