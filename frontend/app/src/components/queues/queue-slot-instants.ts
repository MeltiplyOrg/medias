import { CalendarDate, CalendarDateTime, parseTime, toZoned } from "@internationalized/date";
import type { CalendarDayCell } from "@/components/posts/types";
import { toLocalDateKey } from "@/components/posts/posts-helpers";
import type { PublishingQueue } from "@/types";

export interface QueueSlotInstant {
  instant: string;
  time: string;
  postId: string | undefined;
}

export function queueDayCells(start: CalendarDate, count: number): CalendarDayCell[] {
  return Array.from({ length: count }, (_, index) => {
    const day = start.add({ days: index });
    return {
      date: new Date(day.year, day.month - 1, day.day, 12),
      dayNumber: day.day,
      isCurrentMonth: true,
    };
  });
}

export function queueSlotInstants(
  queue: { timezone: string; slots: readonly Readonly<PublishingQueue["slots"][number]>[] },
  days: CalendarDayCell[],
  posts: readonly { id: string; date: string }[],
): Map<string, QueueSlotInstant[]> {
  const occupied = new Map(posts.map((post) => [new Date(post.date).getTime(), post.id]));
  const byWeekday = new Map<number, { time: string; hour: number; minute: number }[]>();
  for (const slot of queue.slots) {
    const time = parseTime(slot.time);
    const group = byWeekday.get(slot.weekday) ?? [];
    group.push({ time: slot.time, hour: time.hour, minute: time.minute });
    byWeekday.set(slot.weekday, group);
  }
  const result = new Map<string, QueueSlotInstant[]>();
  for (const { date } of days) {
    const slots: QueueSlotInstant[] = [];
    for (const slot of byWeekday.get(date.getDay()) ?? []) {
      const civil = new CalendarDateTime(
        date.getFullYear(),
        date.getMonth() + 1,
        date.getDate(),
        slot.hour,
        slot.minute,
      );
      const zoned = toZoned(civil, queue.timezone, "later");
      if (
        zoned.year !== civil.year ||
        zoned.month !== civil.month ||
        zoned.day !== civil.day ||
        zoned.hour !== civil.hour ||
        zoned.minute !== civil.minute
      )
        continue;
      const instant = zoned.toDate();
      slots.push({
        instant: instant.toISOString(),
        time: slot.time,
        postId: occupied.get(instant.getTime()),
      });
    }
    slots.sort((a, b) => a.instant.localeCompare(b.instant));
    result.set(toLocalDateKey(date), slots);
  }
  return result;
}
