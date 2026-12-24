import type { PublishingQueue } from "@/types";
import { WEEK_ORDER } from "./queue-weekdays";

export type SlotDraft = PublishingQueue["slots"][number] & { key: string };

export const MAX_SLOTS = 168;

function slot(weekday: number, time: string): SlotDraft {
  return { weekday, time, key: crypto.randomUUID() };
}

export function initialSlots(queue: PublishingQueue | null): SlotDraft[] {
  return (queue?.slots ?? [{ weekday: 1, time: "09:00" }]).map(({ weekday, time }) =>
    slot(weekday, time),
  );
}

export function freeSlot(slots: readonly SlotDraft[], weekday: number): SlotDraft | null {
  if (slots.length >= MAX_SLOTS) return null;
  const [hour, minute] = (slots.at(-1)?.time ?? "09:00").split(":");
  const taken = new Set(slots.flatMap((entry) => (entry.weekday === weekday ? [entry.time] : [])));
  for (let offset = 0; offset < 24; offset++) {
    const time = `${String((Number(hour) + offset) % 24).padStart(2, "0")}:${minute}`;
    if (!taken.has(time)) return slot(weekday, time);
  }
  return null;
}

export function everyDay(slots: readonly SlotDraft[], time: string): SlotDraft[] {
  const covered = new Set(slots.flatMap((entry) => (entry.time === time ? [entry.weekday] : [])));
  const added = WEEK_ORDER.flatMap((weekday) =>
    covered.has(weekday) ? [] : [slot(weekday, time)],
  );
  return [...slots, ...added].slice(0, MAX_SLOTS);
}
