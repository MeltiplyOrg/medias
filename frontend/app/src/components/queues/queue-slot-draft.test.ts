import { describe, expect, it } from "vite-plus/test";

import { everyDay, freeSlot, initialSlots, MAX_SLOTS, type SlotDraft } from "./queue-slot-draft";

function draft(...slots: [number, string][]): SlotDraft[] {
  return slots.map(([weekday, time]) => ({ weekday, time, key: `${weekday}/${time}` }));
}

function plain(slots: readonly SlotDraft[]) {
  return slots.map(({ weekday, time }) => [weekday, time]);
}

describe("initialSlots", () => {
  it("starts a new Queue with one Monday morning slot", () => {
    expect(plain(initialSlots(null))).toEqual([[1, "09:00"]]);
  });
});

describe("freeSlot", () => {
  it("repeats the last time on another day", () => {
    expect(plain([freeSlot(draft([1, "10:30"]), 2)!])).toEqual([[2, "10:30"]]);
  });

  it("steps past a time the day already has and wraps at midnight", () => {
    const slots = draft([3, "23:00"]);

    expect(freeSlot(slots, 3)?.time).toBe("00:00");
  });

  it("offers nothing once the day or the Queue is full", () => {
    const fullDay = draft(
      ...Array.from({ length: 24 }, (_, hour): [number, string] => [
        1,
        `${String(hour).padStart(2, "0")}:00`,
      ]),
    );
    const fullQueue = Array.from({ length: MAX_SLOTS }, () => draft([0, "09:00"])[0]);

    expect(freeSlot(fullDay, 1)).toBeNull();
    expect(freeSlot(fullQueue, 1)).toBeNull();
  });
});

describe("everyDay", () => {
  it("adds the time only to the days that lack it", () => {
    const slots = everyDay(draft([1, "09:00"], [5, "09:00"], [5, "18:00"]), "09:00");

    expect(slots.filter((entry) => entry.time === "09:00").map((entry) => entry.weekday)).toEqual([
      1, 5, 2, 3, 4, 6, 0,
    ]);
    expect(slots).toHaveLength(8);
  });
});
