// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { I18nProvider } from "@/lib/i18n";
import type { PublishingQueue } from "@/types";
import { QueuePicker } from "./queue-picker";

const queue: PublishingQueue = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  brand_profile_id: "profile-1",
  name: "Weekly",
  timezone: "UTC",
  slots: [{ weekday: 1, time: "09:00" }],
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

function scheduleWith(queues: readonly PublishingQueue[], refetch = vi.fn()) {
  return {
    queueQuery: {
      data: { pages: [{ items: queues, next_cursor: null }] },
      error: null,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isPending: false,
      refetch,
    },
    queues,
    selectedQueue: queues.find((entry) => entry.id === queue.id),
  };
}

function renderPicker(schedule: ReturnType<typeof scheduleWith>) {
  return render(
    <I18nProvider>
      <QueuePicker
        schedule={schedule}
        profileCount={1}
        membership={undefined}
        onSelect={() => {}}
        onManage={() => {}}
      />
    </I18nProvider>,
  );
}

afterEach(cleanup);

describe("QueuePicker freshness", () => {
  it("revalidates when opened and shows a concurrently changed timezone", () => {
    const refetch = vi.fn();
    const view = renderPicker(scheduleWith([queue], refetch));

    fireEvent.click(screen.getByRole("combobox", { name: "Publishing Queue" }));
    expect(refetch).toHaveBeenCalledTimes(1);

    const changed = { ...queue, timezone: "Pacific/Kiritimati" };
    view.rerender(
      <I18nProvider>
        <QueuePicker
          schedule={scheduleWith([changed], refetch)}
          profileCount={1}
          membership={undefined}
          onSelect={() => {}}
          onManage={() => {}}
        />
      </I18nProvider>,
    );
    expect(screen.getByText("Pacific/Kiritimati")).toBeInTheDocument();
    expect(screen.queryByText("UTC")).not.toBeInTheDocument();
  });

  it("does not offer a concurrently deleted queue after revalidation", () => {
    const refetch = vi.fn();
    renderPicker(scheduleWith([], refetch));

    fireEvent.click(screen.getByRole("combobox", { name: "Publishing Queue" }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("option", { name: "Weekly" })).not.toBeInTheDocument();
    expect(screen.getByText("Choose a Queue")).toBeInTheDocument();
  });
});
