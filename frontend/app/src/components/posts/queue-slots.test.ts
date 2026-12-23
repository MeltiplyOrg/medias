import { describe, expect, it } from "vite-plus/test";
import { nextFreeSlot } from "./queue-slots";

describe("nextFreeSlot", () => {
  it("moves to the next weekday at the same time", () => {
    expect(nextFreeSlot([{ weekday: 1, time: "09:00" }])).toEqual({ weekday: 2, time: "09:00" });
    expect(nextFreeSlot([{ weekday: 6, time: "18:30" }])).toEqual({ weekday: 0, time: "18:30" });
  });

  it("never offers a slot that is already taken", () => {
    const slots = [{ weekday: 1, time: "09:00" }];
    while (slots.length < 168) {
      slots.push(nextFreeSlot(slots));
    }
    expect(new Set(slots.map((slot) => `${slot.weekday}/${slot.time}`)).size).toBe(168);
  });
});
