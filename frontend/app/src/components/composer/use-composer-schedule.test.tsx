// @vitest-environment jsdom

import { act, cleanup, renderHook, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { queryKeys } from "@/lib/queries";
import { createSignedInQueryClient, createSignedInWrapper, signedInTestId } from "@/test/signed-in";
import type { PublishingQueue } from "@/types";
import { useComposerSchedule } from "./use-composer-schedule";

const profileId = "123e4567-e89b-42d3-a456-426614174001";
const queue: PublishingQueue = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  brand_profile_id: profileId,
  name: "Weekly",
  timezone: "UTC",
  slots: [{ weekday: 1, time: "09:00" }],
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const network = {
  items: [queue],
  nextCursor: null as string | null,
};

const server = setupServer(
  http.get("http://localhost:8787/api/v1/queues", ({ request }) => {
    const cursor = new URL(request.url).searchParams.get("cursor");
    if (network.nextCursor === null || cursor === network.nextCursor) {
      return HttpResponse.json({ items: network.items, next_cursor: null });
    }
    return HttpResponse.json({ items: [], next_cursor: network.nextCursor });
  }),
  http.post("/__frontend-telemetry", () => new HttpResponse(null, { status: 204 })),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

afterEach(() => {
  cleanup();
  server.resetHandlers();
  network.items = [queue];
  network.nextCursor = null;
});

function renderSchedule() {
  const queryClient = createSignedInQueryClient();
  const view = renderHook(
    () =>
      useComposerSchedule({
        initialDate: undefined,
        initialPostId: undefined,
        timeZone: "UTC",
        selectedProfileIds: [profileId],
      }),
    { wrapper: createSignedInWrapper(queryClient) },
  );
  return { queryClient, ...view };
}

describe("useComposerSchedule queue freshness", () => {
  it("clears a selected queue missing after the queue list is revalidated", async () => {
    const { result, queryClient } = renderSchedule();
    await screen.findByTestId(signedInTestId);
    await waitFor(() => expect(result.current).toBeTruthy());
    act(() => result.current.setPublishMode("queue"));
    await waitFor(() => expect(result.current.queues).toHaveLength(1));
    act(() => result.current.setSelectedQueueId(queue.id));
    expect(result.current.selectedQueue?.id).toBe(queue.id);

    network.items = [];
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.queues(profileId) });
    });

    await waitFor(() => expect(result.current.selectedQueueId).toBe(""));
  });

  it("keeps a selection while later pages may still contain it", async () => {
    network.nextCursor = queue.id;
    const { result, queryClient } = renderSchedule();
    await screen.findByTestId(signedInTestId);
    await waitFor(() => expect(result.current).toBeTruthy());
    act(() => result.current.setPublishMode("queue"));
    await waitFor(() => expect(result.current.queueQuery.isPending).toBe(false));
    expect(result.current.queues).toHaveLength(0);

    await act(async () => {
      await result.current.queueQuery.fetchNextPage();
    });
    await waitFor(() => expect(result.current.queues).toEqual([queue]));
    act(() => result.current.setSelectedQueueId(queue.id));

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.queues(profileId) });
    });
    await waitFor(() => expect(result.current.queueQuery.isFetching).toBe(false));

    expect(result.current.selectedQueueId).toBe(queue.id);
  });
});
