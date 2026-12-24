import { CalendarDate } from "@internationalized/date";
import { describe, expect, it } from "vite-plus/test";

import type { PostRow } from "@/components/posts/types";
import { sentLineup, upcomingEntry, upcomingLineup } from "./queue-lineup-model";

const queue = {
  timezone: "Europe/Berlin",
  slots: [
    { weekday: 4, time: "09:00" },
    { weekday: 4, time: "18:00" },
    { weekday: 5, time: "09:00" },
  ],
};
const now = new Date("2026-12-24T11:00:00Z");
const start = new CalendarDate(2026, 12, 24);

function row(id: string, date: string): PostRow {
  return { id, date, status: "scheduled", channels: [], brandProfileId: "profile" };
}

function summary(days: ReturnType<typeof upcomingLineup>) {
  return days.map((day) => [
    day.key,
    day.entries.map((entry) => `${entry.time} ${entry.row?.id ?? "-"}`),
  ]);
}

describe("upcomingLineup", () => {
  it("drops elapsed empty slots but keeps what already went out today", () => {
    const rows = [row("sent", "2026-12-24T08:00:00Z")];

    expect(summary(upcomingLineup({ queue, rows: [], start, count: 2, now }))).toEqual([
      ["2026-12-24", ["18:00 -"]],
      ["2026-12-25", ["09:00 -"]],
    ]);
    expect(summary(upcomingLineup({ queue, rows, start, count: 2, now }))).toEqual([
      ["2026-12-24", ["09:00 sent", "18:00 -"]],
      ["2026-12-25", ["09:00 -"]],
    ]);
  });

  it("keeps a reservation the current plan no longer has, in time order", () => {
    const rows = [row("off-plan", "2026-12-24T14:30:00Z"), row("planned", "2026-12-25T08:00:00Z")];

    expect(summary(upcomingLineup({ queue, rows, start, count: 2, now }))).toEqual([
      ["2026-12-24", ["15:30 off-plan", "18:00 -"]],
      ["2026-12-25", ["09:00 planned"]],
    ]);
  });

  it("shows both Posts that share one instant", () => {
    const rows = [row("first", "2026-12-25T08:00:00Z"), row("second", "2026-12-25T08:00:00Z")];
    const [, friday] = upcomingLineup({ queue, rows, start, count: 2, now });

    expect(new Set(friday.entries.map((entry) => entry.row?.id))).toEqual(
      new Set(["first", "second"]),
    );
    expect(friday.entries).toHaveLength(2);
  });

  it("leaves out days with nothing on them", () => {
    const days = upcomingLineup({ queue, rows: [], start, count: 8, now });

    expect(days.map((day) => day.key)).toEqual(["2026-12-24", "2026-12-25", "2026-12-31"]);
  });
});

describe("upcomingEntry", () => {
  it("finds the next reservation and the next free future slot", () => {
    const rows = [row("sent", "2026-12-24T08:00:00Z"), row("next", "2026-12-24T17:00:00Z")];
    const days = upcomingLineup({ queue, rows, start, count: 2, now });

    expect(upcomingEntry(days, now, true)?.row?.id).toBe("next");
    expect(upcomingEntry(days, now, false)?.instant).toBe("2026-12-25T08:00:00.000Z");
  });
});

describe("sentLineup", () => {
  it("lists past reservations newest first, grouped by the queue's day", () => {
    const rows = [
      row("older", "2026-12-17T08:00:00Z"),
      row("late-night", "2026-12-22T23:30:00Z"),
      row("morning", "2026-12-23T08:00:00Z"),
      row("future", "2026-12-25T08:00:00Z"),
    ];

    expect(summary(sentLineup(rows, "Europe/Berlin", now))).toEqual([
      ["2026-12-23", ["09:00 morning", "00:30 late-night"]],
      ["2026-12-17", ["09:00 older"]],
    ]);
  });
});
