import type { PublishingQueue } from "@/types";

type QueueSlot = PublishingQueue["slots"][number];

export function nextFreeSlot(slots: readonly QueueSlot[]): QueueSlot {
  const last = slots[slots.length - 1];
  const [hour, minute] = last.time.split(":");
  const taken = new Set(slots.map((slot) => `${slot.weekday}/${slot.time}`));
  for (let offset = 1; offset <= 168; offset++) {
    const weekday = (last.weekday + offset) % 7;
    const shifted = (Number(hour) + Math.floor((offset - 1) / 7)) % 24;
    const time = `${String(shifted).padStart(2, "0")}:${minute}`;
    if (!taken.has(`${weekday}/${time}`)) return { weekday, time };
  }
  return last;
}
