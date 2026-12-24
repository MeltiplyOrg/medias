import { useMemo } from "react";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { cn } from "@medias/ui/utils";
import { useSmoothScrollContainer } from "@/components/layout/smooth-scroll";
import { useI18n } from "@/lib/i18n";
import { CalendarDay } from "./calendar-day";
import { calendarRowsClass } from "./calendar-day-layout";
import type { CalendarPeriod } from "./calendar-dates";
import { CalendarCellCard } from "./calendar-post-card";
import { CalendarSample } from "./calendar-sample";
import type { CalendarSlot } from "./calendar-slots";
import { toLocalDateKey } from "./posts-helpers";
import type { CalendarDayCell, PostRow } from "./types";
import type { CalendarFormats } from "./use-calendar-formats";

export interface CalendarMonthGridProps {
  days: CalendarDayCell[];
  weekDays: CalendarDayCell[];
  mode: CalendarPeriod;
  formats: CalendarFormats;
  timeline?: { now: Date; slots: Map<string, CalendarSlot[]> };
  postsByDay: Map<string, PostRow[]>;
  postById: Map<string, PostRow>;
  today: string;
  liftedDays: string[];
  isLoading: boolean;
  canSchedule: boolean;
  selectionActive: boolean;
  formatTime: (date: string) => string;
  renderPost: (row: PostRow) => React.ReactElement;
  onCellClick?: (date: Date) => void;
  onOpenDay: (date: Date, element: Element) => void;
  onScheduleDate: (date: Date) => void;
  onViewDetails: (postId: string) => void;
}

function WeekdayHeader({ days, format }: { days: CalendarDayCell[]; format: Intl.DateTimeFormat }) {
  return (
    <div className="grid grid-cols-7 border-b border-line">
      {days.map((day) => (
        <div key={day.dayNumber} className="px-2.5 py-2 text-xs font-medium text-ink-3">
          {format.format(day.date)}
        </div>
      ))}
    </div>
  );
}

function CalendarGridSkeleton({
  days,
  mode,
  timeline,
  canSchedule,
  formatTime,
  renderPost,
}: Pick<
  CalendarMonthGridProps,
  "days" | "mode" | "timeline" | "canSchedule" | "formatTime" | "renderPost"
>) {
  const { t } = useI18n();
  const cards = mode === "month" && !timeline;
  return (
    <MeasuredSkeleton
      layout="overlay"
      announce={!timeline}
      label={t("Loading posts…")}
      sample={
        <CalendarSample
          days={days}
          mode={mode}
          timeline={Boolean(timeline)}
          canSchedule={canSchedule}
          hasSlots={(date) => Boolean(timeline?.slots.get(toLocalDateKey(date))?.length)}
          renderChip={
            cards
              ? (row) => (
                  <div
                    key={row.id}
                    className="min-h-0 flex-1 overflow-hidden rounded-card border border-line"
                  >
                    <CalendarCellCard row={row} time={formatTime(row.date)} />
                  </div>
                )
              : renderPost
          }
          perDay={cards ? 1 : undefined}
        />
      }
    />
  );
}

function CalendarDayCells({
  days,
  mode,
  formats,
  timeline,
  postsByDay,
  postById,
  today,
  liftedDays,
  isLoading,
  morphKeys,
  canSchedule,
  formatTime,
  renderPost,
  onCellClick,
  onOpenDay,
  onScheduleDate,
  onViewDetails,
}: Omit<CalendarMonthGridProps, "weekDays" | "selectionActive"> & { morphKeys: Set<string> }) {
  return (
    <div className={cn("grid flex-1 grid-cols-7", calendarRowsClass(mode, Boolean(timeline)))}>
      {days.map((cell) => {
        const key = toLocalDateKey(cell.date);
        return (
          <CalendarDay
            key={key}
            cell={cell}
            mode={mode}
            now={timeline?.now}
            posts={postsByDay.get(key) ?? []}
            slots={timeline?.slots.get(key) ?? []}
            postById={postById}
            isToday={key === today}
            lifted={liftedDays.includes(key)}
            isLoading={isLoading}
            morphs={Boolean(timeline) && morphKeys.has(key)}
            canSchedule={canSchedule}
            fullDate={formats.date.format(cell.date)}
            weekday={formats.weekday.format(cell.date)}
            formatTime={formatTime}
            renderPost={renderPost}
            onCellClick={onCellClick}
            onOpenDay={onOpenDay}
            onScheduleDate={onScheduleDate}
            onViewDetails={onViewDetails}
          />
        );
      })}
    </div>
  );
}

export function CalendarMonthGrid({
  weekDays,
  selectionActive,
  ...cellProps
}: CalendarMonthGridProps) {
  const { days, mode, formats, timeline, isLoading, canSchedule, formatTime, renderPost } =
    cellProps;
  const morphKeys = useMemo(
    () => new Set(weekDays.map((day) => toLocalDateKey(day.date))),
    [weekDays],
  );
  const scrollRef = useSmoothScrollContainer();
  return (
    <div
      ref={scrollRef}
      className={cn(
        "min-h-0 flex-1 overflow-auto overscroll-contain pb-16",
        selectionActive && "pb-32",
      )}
    >
      <div
        className={cn(
          "flex flex-1 flex-col",
          timeline ? "min-w-0 sm:min-h-160 sm:min-w-168" : "min-h-160 min-w-196",
        )}
      >
        {mode === "month" && <WeekdayHeader days={weekDays} format={formats.weekday} />}
        <div className="relative flex flex-1 flex-col">
          <CalendarDayCells {...cellProps} morphKeys={morphKeys} />
          {isLoading && (
            <CalendarGridSkeleton
              days={days}
              mode={mode}
              timeline={timeline}
              canSchedule={canSchedule}
              formatTime={formatTime}
              renderPost={renderPost}
            />
          )}
        </div>
      </div>
    </div>
  );
}
