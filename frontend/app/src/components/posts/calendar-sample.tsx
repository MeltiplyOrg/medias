import type * as React from "react";
import { cn } from "@medias/ui/utils";
import { calendarCellClass, calendarEntriesClass, calendarRowsClass } from "./calendar-day-layout";
import type { CalendarPeriod } from "./calendar-dates";
import { SAMPLE_POST_ROWS } from "./post-sample";
import type { CalendarDayCell, PostRow } from "./types";

const CHIPS_PER_DAY = [2, 1, 0] as const;

export function CalendarSample({
  days,
  mode,
  canSchedule,
  renderChip,
  perDay = 2,
}: {
  days: CalendarDayCell[];
  mode: CalendarPeriod;
  canSchedule: boolean;
  renderChip: (row: PostRow) => React.ReactNode;
  perDay?: number;
}) {
  return (
    <div className={cn("grid h-full grid-cols-7", calendarRowsClass(mode))}>
      {days.map((cell, index) => (
        <div
          key={cell.date.toISOString()}
          className={cn(calendarCellClass(mode), "border-transparent")}
        >
          <div className={cn(mode === "week" && "border-b border-transparent p-2.5")}>
            <div
              className={cn(
                "pointer-coarse:h-11",
                mode === "week" ? "h-7" : canSchedule ? "h-6" : "h-5.5",
              )}
            />
          </div>
          <div
            className={cn(
              calendarEntriesClass(mode),
              mode === "month" && "pointer-coarse:[&>*+*]:hidden",
            )}
          >
            {SAMPLE_POST_ROWS.slice(
              0,
              Math.min(perDay, CHIPS_PER_DAY[index % CHIPS_PER_DAY.length]),
            ).map(renderChip)}
          </div>
        </div>
      ))}
    </div>
  );
}
