// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "@/lib/i18n";
import { PostCalendarGridView, type PostCalendarGridViewProps } from "./post-calendar-grid-view";
import type { PostRow } from "./types";

const date = new Date(2026, 9, 23);
const fullDate = new Intl.DateTimeFormat("en", { dateStyle: "full" }).format(date);

function renderDay(overrides: Partial<PostCalendarGridViewProps> = {}) {
  const props: PostCalendarGridViewProps = {
    posts: ["18:00", "08:00", "11:00"].map((time) => ({
      id: time,
      date: `2026-10-23T${time}:00Z`,
      status: "scheduled",
      channels: [],
      brandProfileId: "profile",
    })),
    isLoading: false,
    calendarMonth: date,
    calendarDays: [{ date, dayNumber: 23, isCurrentMonth: true }],
    onPrevMonth: () => {},
    onNextMonth: () => {},
    onToday: () => {},
    onWeekNavigate: () => {},
    onCellClick: () => {},
    onScheduleDate: () => {},
    onViewDetails: () => {},
    canSchedule: false,
    timeline: {
      mode: "month",
      onModeChange: () => {},
      timeZone: "UTC",
      now: new Date("2026-10-23T00:00:00Z"),
      slots: new Map([
        [
          "2026-10-23",
          [
            { instant: "2026-10-23T18:00:00Z", time: "18:00", postId: "18:00" },
            { instant: "2026-10-23T10:00:00Z", time: "10:00", postId: undefined },
          ],
        ],
      ]),
    },
    ...overrides,
  };
  return render(
    <I18nProvider>
      <PostCalendarGridView {...props} />
    </I18nProvider>,
  );
}

afterEach(cleanup);

function statusPost(status: string): PostRow {
  return {
    id: `status-${status}`,
    date: new Date(2026, 9, 23, 8).toISOString(),
    status,
    channels: [
      {
        id: `status-${status}-channel`,
        postId: `status-${status}`,
        publishDate: new Date(2026, 9, 23, 8).toISOString(),
        status,
        caption: "Status probe",
        attachments: [],
      },
    ],
    brandProfileId: "profile",
  };
}

describe("Calendar loading", () => {
  it("announces once, keeps day controls mounted and drops the placeholder when loaded", () => {
    const { container } = renderDay({ isLoading: true, timeline: undefined, posts: [] });
    expect(screen.getByRole("status")).toHaveTextContent("Loading posts…");
    expect(container.querySelectorAll("[data-measured-skeleton]")).toHaveLength(1);
    expect(screen.getByRole("button", { name: `View posts on ${fullDate}` })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Untitled post/ })).toBeNull();
    cleanup();

    const loaded = renderDay({ timeline: undefined });
    expect(loaded.container.querySelector("[data-measured-skeleton]")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("leaves the announcement to the Queue calendar", () => {
    const { container } = renderDay({ isLoading: true });
    expect(container.querySelector("[data-measured-skeleton]")).not.toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("Posts calendar empty state", () => {
  it("explains that unscheduled drafts are outside the calendar in Month and Week", () => {
    renderDay({ posts: [], timeline: undefined });

    expect(screen.getByText("Unscheduled drafts remain in Table and Grid.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Week" }));
    expect(screen.getAllByText("Nothing scheduled").length).toBeGreaterThan(0);
  });
});

const busyDay = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"].map(
  (time) => ({
    id: time,
    date: `2026-10-23T${time}:00Z`,
    status: "scheduled",
    channels: [],
    brandProfileId: "profile",
  }),
);

const crowdedDay = Array.from({ length: 14 }, (_, index) => {
  const time = `09:${String(index).padStart(2, "0")}`;
  return { ...busyDay[0], id: time, date: `2026-10-23T${time}:00Z` };
});

describe("Posts Month entries", () => {
  it("opens a single Post straight from its date card", () => {
    const onViewDetails = vi.fn();
    renderDay({ posts: [statusPost("scheduled")], timeline: undefined, onViewDetails });
    fireEvent.click(screen.getByRole("button", { name: "Status probe" }));
    expect(onViewDetails).toHaveBeenCalledWith("status-scheduled");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lists a busy day inside one card and counts the rest", () => {
    renderDay({ posts: busyDay, timeline: undefined, onCellClick: undefined });
    expect(screen.getByText("+3 more")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /Untitled post/ })).toHaveLength(0);
  });

  it("fans a busy day out twelve at a time and stays open while a post is viewed", () => {
    const onViewDetails = vi.fn();
    renderDay({ posts: crowdedDay, timeline: undefined, onCellClick: undefined, onViewDetails });
    fireEvent.click(screen.getByRole("button", { name: `Show all 14 posts on ${fullDate}` }));

    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getAllByRole("button", { name: /Untitled post/ })).toHaveLength(12);
    expect(dialog.getByText("1–12 of 14")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Previous posts" })).toBeDisabled();

    fireEvent.click(dialog.getByRole("button", { name: "Next posts" }));
    expect(dialog.getByText("13–14 of 14")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Next posts" })).toBeDisabled();
    expect(dialog.getByRole("button", { name: "Close" })).toBeInTheDocument();

    fireEvent.click(dialog.getAllByRole("button", { name: /Untitled post/ })[1]);
    expect(onViewDetails).toHaveBeenCalledWith("09:13");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("leaves an empty date without a dead control", () => {
    renderDay({ posts: [], timeline: undefined, onCellClick: undefined });
    expect(screen.queryByRole("button", { name: /View posts on/ })).toBeNull();
  });
});

describe("Queue Month entries", () => {
  it("shows the earliest three slots and off-plan Posts in chronological order", () => {
    const { container } = renderDay();
    expect([...container.querySelectorAll("time")].map((time) => time.dateTime)).toEqual([
      "2026-10-23T08:00:00Z",
      "2026-10-23T10:00:00Z",
      "2026-10-23T11:00:00Z",
    ]);
  });

  it("includes filled and unfilled counts in the date button name", () => {
    renderDay();
    expect(
      screen.getByRole("button", {
        name: `View posts on ${fullDate} · 1 filled · 1 unfilled`,
      }),
    ).toBeInTheDocument();
  });

  it.each([
    { isLoading: true },
    { timeline: undefined },
    {
      posts: [],
      timeline: {
        mode: "month" as const,
        onModeChange: () => {},
        timeZone: "UTC",
        now: date,
        slots: new Map(),
      },
    },
  ])("keeps the date-only name without a visible summary: %j", (overrides) => {
    renderDay(overrides);
    expect(screen.getByRole("button", { name: `View posts on ${fullDate}` })).toBeInTheDocument();
  });
});

describe("Calendar chip publication status", () => {
  it.each([
    { status: "published", tone: "green", icon: "text-green" },
    { status: "failed", tone: "red", icon: "text-red" },
    { status: "needs_reconciliation", tone: "orange", icon: "text-orange" },
    { status: "cancel_requested", tone: "orange", icon: "text-orange" },
    { status: "scheduled", tone: "accent", icon: "text-accent" },
    { status: "queued", tone: "accent", icon: "text-accent" },
    { status: "processing", tone: "accent", icon: "text-accent" },
    { status: "awaiting_provider", tone: "accent", icon: "text-accent" },
    { status: "draft", tone: "neutral", icon: "text-ink-3" },
    { status: "cancelled", tone: "neutral", icon: "text-ink-3" },
    { status: "future_provider_status", tone: "neutral", icon: "text-ink-3" },
  ] as const)("renders $status with its canonical month tone", ({ status, tone, icon }) => {
    renderDay({ posts: [statusPost(status)], timeline: undefined });
    const button = screen.getByRole("button", { name: "Status probe" });
    const iconElement = button.querySelector("svg");
    if (!iconElement) throw new Error("Calendar chip is missing its status icon");

    expect(button).toHaveAttribute("data-tone", tone);
    expect(iconElement).toHaveClass(icon);
  });

  it("keeps Reconciliation caution distinct from a red failure on the month grid", () => {
    renderDay({ posts: [statusPost("needs_reconciliation")], timeline: undefined });
    const button = screen.getByRole("button", { name: "Status probe" });

    expect(button).toHaveAttribute("data-tone", "orange");
    expect(button).not.toHaveAttribute("data-tone", "red");
  });

  it("locates a status chip by its shared caption while rendering the canonical week badge", () => {
    renderDay({
      posts: [statusPost("future_provider_status")],
      timeline: {
        mode: "week",
        onModeChange: () => {},
        timeZone: "UTC",
        now: new Date("2026-10-23T00:00:00Z"),
        slots: new Map(),
      },
    });
    const button = screen.getByRole("button", { name: /Status probe/ });

    expect(button).toHaveClass("bg-surface");
    expect(button.querySelector("svg")).toHaveClass("text-ink-3");
    expect(within(button).getByText(/Unknown/)).toBeInTheDocument();
  });

  it("keeps Reconciliation orange in the Week time canvas, never red", () => {
    renderDay({
      posts: [statusPost("needs_reconciliation")],
      timeline: {
        mode: "week",
        onModeChange: () => {},
        timeZone: "UTC",
        now: new Date("2026-10-23T00:00:00Z"),
        slots: new Map(),
      },
    });
    const button = screen.getByRole("button", { name: /Status probe/ });

    expect(button).toHaveAttribute("data-tone", "orange");
    expect(button).not.toHaveAttribute("data-tone", "red");
  });
});
