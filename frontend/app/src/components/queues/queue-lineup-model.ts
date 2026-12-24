import { fromDate, parseDate, type CalendarDate } from "@internationalized/date";
import { calendarDateKey, calendarLabelDate } from "@/components/posts/calendar-dates";
import { toLocalDateKey } from "@/components/posts/posts-helpers";
import type { PostRow } from "@/components/posts/types";
import type { PublishingQueue } from "@/types";
import { queueDayCells, queueSlotInstants } from "./queue-slot-instants";

export interface LineupEntry {
  instant: string;
  time: string;
  row: PostRow | null;
}

export interface LineupDay {
  key: string;
  date: Date;
  entries: LineupEntry[];
}

export function queueWallTime(instant: string, timeZone: string): string {
  const { hour, minute } = fromDate(new Date(instant), timeZone);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function byInstant(a: LineupEntry, b: LineupEntry): number {
  return Date.parse(a.instant) - Date.parse(b.instant);
}

function reservation(row: PostRow, timeZone: string): LineupEntry {
  return { instant: row.date, time: queueWallTime(row.date, timeZone), row };
}

export function upcomingLineup({
  queue,
  rows,
  start,
  count,
  now,
}: {
  queue: Pick<PublishingQueue, "timezone" | "slots">;
  rows: readonly PostRow[];
  start: CalendarDate;
  count: number;
  now: Date;
}): LineupDay[] {
  const cells = queueDayCells(start, count);
  const slotsByDay = queueSlotInstants(queue, cells, rows);
  const unplaced = new Map(rows.map((row) => [row.id, row]));
  const days = cells.map(({ date }): LineupDay => {
    const key = toLocalDateKey(date);
    const entries: LineupEntry[] = [];
    for (const { instant, time, postId } of slotsByDay.get(key) ?? []) {
      const row = postId === undefined ? undefined : unplaced.get(postId);
      if (row) unplaced.delete(row.id);
      if (row || Date.parse(instant) > now.getTime())
        entries.push({ instant, time, row: row ?? null });
    }
    return { key, date, entries };
  });
  const dayByKey = new Map(days.map((day) => [day.key, day]));
  for (const row of unplaced.values()) {
    const day = dayByKey.get(calendarDateKey(row.date, queue.timezone));
    day?.entries.push(reservation(row, queue.timezone));
  }
  for (const day of days) day.entries.sort(byInstant);
  return days.filter((day) => day.entries.length > 0);
}

export function sentLineup(rows: readonly PostRow[], timeZone: string, now: Date): LineupDay[] {
  const sent = rows
    .flatMap((row) => (Date.parse(row.date) <= now.getTime() ? [reservation(row, timeZone)] : []))
    .sort((a, b) => byInstant(b, a));
  const days = new Map<string, LineupDay>();
  for (const entry of sent) {
    const key = calendarDateKey(entry.instant, timeZone);
    const day = days.get(key) ?? { key, date: calendarLabelDate(parseDate(key)), entries: [] };
    day.entries.push(entry);
    days.set(key, day);
  }
  return [...days.values()];
}

export function upcomingEntry(
  days: readonly LineupDay[],
  now: Date,
  filled: boolean,
): LineupEntry | undefined {
  return days
    .flatMap((day) => day.entries)
    .find((entry) => Date.parse(entry.instant) > now.getTime() && (entry.row !== null) === filled);
}
