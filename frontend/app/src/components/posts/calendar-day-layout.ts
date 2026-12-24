import { cn } from "@medias/ui/utils";
import type { CalendarPeriod } from "./calendar-dates";

export function calendarRowsClass(mode: CalendarPeriod): string {
  return mode === "week" ? "grid-rows-1" : "auto-rows-[minmax(136px,1fr)]";
}

export function calendarCellClass(mode: CalendarPeriod): string {
  return cn(
    "flex min-w-0 flex-col border-b border-r border-line [&:nth-child(7n)]:border-r-0",
    mode === "month" ? "gap-0.75 p-1.5" : "min-h-0",
  );
}

export function calendarEntriesClass(mode: CalendarPeriod): string {
  return cn(
    "flex min-w-0 flex-col",
    mode === "month" ? "min-h-0 flex-1 gap-0.75" : "flex-1 gap-1.5 overflow-y-auto p-2",
  );
}
