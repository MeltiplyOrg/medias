import { describe, expect, it } from "vite-plus/test";

import type { SelfhostRuntimeOperations } from "../src/bindings";
import { fakeEnv } from "../test-support/fakes";
import { envelope, send } from "../test-support/http";

const runtimeStatus = {
  checked_at: "2026-02-01T00:00:00.000Z",
  dead_letters: [
    {
      attempts: 3,
      created_at: "2026-02-01T00:00:00.000Z",
      id: "00000000-0000-4000-8000-000000000777",
      queue: "publishing-dlq",
    },
  ],
  dispatcher: { last_error_at: null, last_run_at: "2026-02-01T00:00:00.000Z", status: "running" },
  mail: { configured: true },
  processor: { checked_at: "2026-02-01T00:00:00.000Z", status: "online" },
  queues: [
    {
      backlog_count: 2,
      dead_letter: true,
      delayed_count: 0,
      max_attempts: 3,
      name: "publishing-dlq",
      oldest_message_at: "2026-02-01T00:00:00.000Z",
      source_queue: "publishing",
    },
  ],
  schedules: [
    {
      cron: "0 * * * *",
      delivered_at: "2026-02-01T00:00:00.000Z",
      name: "schedule-hourly",
      outcome: "ok",
      scheduled_at: "2026-02-01T00:00:00.000Z",
    },
  ],
};
const publicRuntimeStatus = {
  ...runtimeStatus,
  queues: runtimeStatus.queues.map(
    ({ max_attempts: _maxAttempts, source_queue: _sourceQueue, ...queue }) => queue,
  ),
  schedules: runtimeStatus.schedules.map(({ cron: _cron, ...schedule }) => schedule),
};

function environment(runtime?: Partial<SelfhostRuntimeOperations>) {
  return fakeEnv({
    ALLOWED_ORIGINS: "http://localhost:3000",
    APP_URL: "http://localhost:3000",
    ENVIRONMENT: "test",
    ...(runtime ? { SELFHOST_RUNTIME: runtime as SelfhostRuntimeOperations } : {}),
  });
}

describe("installation runtime operations", () => {
  it("requires the installation owner", async () => {
    const response = await send({ path: "/api/v1/installation/runtime" });
    expect([response.status, response.text]).toEqual([
      403,
      envelope("installation_owner_required", "The installation owner role is required."),
    ]);
  });

  it("reports runtime operations as unavailable without the self-host binding", async () => {
    const response = await send({
      installationOwner: true,
      path: "/api/v1/installation/runtime",
    });
    expect(response.status).toBe(200);
    expect(JSON.parse(response.text).available).toBe(false);
  });

  it("returns queue, processor, mail, cron, and dead-letter status to the owner", async () => {
    const response = await send({
      environment: environment({
        status: async () => ({
          ...runtimeStatus,
          dead_letters: runtimeStatus.dead_letters.map((item) => ({
            ...item,
            recipient: "person@example.test",
          })),
          operator_token: "must-not-leak",
        }),
      }),
      installationOwner: true,
      path: "/api/v1/installation/runtime",
    });
    expect(response.status).toBe(200);
    const body = JSON.parse(response.text);
    expect(body).toEqual({ available: true, ...publicRuntimeStatus });
    expect(body).not.toHaveProperty("operator_token");
    expect(body.dead_letters[0]).not.toHaveProperty("recipient");
    expect(body.queues[0]).not.toHaveProperty("max_attempts");
    expect(body.queues[0]).not.toHaveProperty("source_queue");
    expect(body.schedules[0]).not.toHaveProperty("cron");
  });

  it("requires an Idempotency-Key before touching the runtime", async () => {
    let calls = 0;
    const response = await send({
      environment: environment({
        replayDeadLetter: async () => {
          calls += 1;
          return { replayed: 1 };
        },
      }),
      installationOwner: true,
      key: null,
      method: "POST",
      path: "/api/v1/installation/runtime/dead-letters/publishing-dlq/00000000-0000-4000-8000-000000000777/replay",
    });
    expect(response.status).toBe(400);
    expect(JSON.parse(response.text).error.code).toBe("idempotency_key_required");
    expect(calls).toBe(0);
  });

  it("applies the existing origin protection before replay", async () => {
    let calls = 0;
    const response = await send({
      environment: environment({
        replayDeadLetter: async () => {
          calls += 1;
          return { replayed: 1 };
        },
      }),
      headers: { Origin: "https://evil.example" },
      installationOwner: true,
      method: "POST",
      path: "/api/v1/installation/runtime/dead-letters/publishing-dlq/00000000-0000-4000-8000-000000000777/replay",
    });
    expect([response.status, response.text]).toEqual([
      403,
      envelope("invalid_request", "The origin is not allowed."),
    ]);
    expect(calls).toBe(0);
  });

  it("validates the replay target before calling the runtime", async () => {
    const replayDeadLetter = async () => ({ replayed: 1 });
    const response = await send({
      environment: environment({ replayDeadLetter }),
      installationOwner: true,
      method: "POST",
      path: "/api/v1/installation/runtime/dead-letters/PUBLISHING/nope/replay",
    });
    expect([response.status, response.text]).toEqual([
      400,
      envelope("invalid_request", "queue must use lowercase letters, numbers, and hyphens."),
    ]);
  });

  it("requires the installation owner for replay", async () => {
    const response = await send({
      method: "POST",
      path: "/api/v1/installation/runtime/dead-letters/publishing-dlq/00000000-0000-4000-8000-000000000777/replay",
    });
    expect([response.status, response.text]).toEqual([
      403,
      envelope("installation_owner_required", "The installation owner role is required."),
    ]);
  });
});
