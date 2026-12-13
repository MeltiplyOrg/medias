// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { Toaster, toast } from "@meltiply/ui/toast";

import { AppAuthProvider } from "@/components/auth/auth-provider";
import type { InstallationRuntimeStatus } from "@/lib/api";

import { RuntimeSettings } from "./runtime-settings";

const runtime: InstallationRuntimeStatus = {
  available: true,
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
      name: "publishing-dlq",
      oldest_message_at: "2026-02-01T00:00:00.000Z",
    },
  ],
  schedules: [
    {
      delivered_at: "2026-02-01T00:00:00.000Z",
      name: "schedule-hourly",
      outcome: "ok",
      scheduled_at: "2026-02-01T00:00:00.000Z",
    },
  ],
};

const state = {
  replayRequests: [] as { idempotencyKey: string | null; jobId: unknown; queue: unknown }[],
};

const server = setupServer(
  http.get("*/api/auth/get-session", () =>
    HttpResponse.json({
      session: { expiresAt: "2099-02-01T00:00:00.000Z", id: "session-1", userId: "user-1" },
      user: { email: "owner@example.com", id: "user-1" },
    }),
  ),
  http.get("*/api/v1/installation/runtime", () => HttpResponse.json(runtime)),
  http.post(
    "*/api/v1/installation/runtime/dead-letters/:queue/:jobId/replay",
    ({ params, request }) => {
      state.replayRequests.push({
        idempotencyKey: request.headers.get("Idempotency-Key"),
        jobId: params.jobId,
        queue: params.queue,
      });
      return HttpResponse.json({ replayed: 1 });
    },
  ),
);

function renderRuntime() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AppAuthProvider>
        <RuntimeSettings enabled />
        <Toaster />
      </AppAuthProvider>
    </QueryClientProvider>,
  );
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));

beforeEach(() => {
  state.replayRequests = [];
});

afterEach(() => {
  toast.dismiss();
  cleanup();
  server.resetHandlers();
});

afterAll(() => server.close());

describe("runtime settings", () => {
  it("shows infrastructure status separately from Publishing Queues", async () => {
    renderRuntime();
    expect(
      await screen.findByText(
        "Infrastructure queues move background work. They are separate from Publishing Queues, which define posting slots.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("publishing-dlq").length).toBeGreaterThan(0);
    expect(screen.getByText("schedule-hourly")).toBeInTheDocument();
    expect(screen.getByText("00000000-0000-4000-8000-000000000777")).toBeInTheDocument();
  });

  it("replays the selected dead-letter item through the API boundary", async () => {
    renderRuntime();
    fireEvent.click(await screen.findByRole("button", { name: "Replay" }));
    await waitFor(() => expect(state.replayRequests).toHaveLength(1));
    expect(state.replayRequests[0]).toEqual({
      idempotencyKey: expect.stringMatching(/./),
      jobId: "00000000-0000-4000-8000-000000000777",
      queue: "publishing-dlq",
    });
  });
});
