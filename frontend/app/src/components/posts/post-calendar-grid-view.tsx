import React, { useCallback, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@medias/ui/button";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { TooltipProvider } from "@medias/ui/tooltip";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { toLocalDateKey } from "./posts-helpers";
import { useSmoothScrollContainer } from "@/components/layout/smooth-scroll";
import type { PostRow, CalendarDayCell } from "./types";
import { CalendarTimeGrid } from "./calendar-time-grid";
import { calendarDateKey, type CalendarPeriod } from "./calendar-dates";
import type { CalendarSlot } from "./calendar-slots";
import { calendarRowsClass } from "./calendar-day-layout";
import { byTime } from "./calendar-month-entries";
import { CalendarDay } from "./calendar-day";
import { CalendarPostChip } from "./calendar-chips";
import { CalendarSample } from "./calendar-sample";
import { CalendarCellCard } from "./calendar-post-card";
import { CalendarFanRing, type FanOrigin } from "./calendar-fan-ring";

export interface PostCalendarGridViewProps {
  posts: PostRow[];
  isLoading: boolean;
  calendarMonth: Date;
  calendarDays: CalendarDayCell[];
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onWeekNavigate: (offset: number) => void;
  onCellClick?: (date: Date) => void;
  onScheduleDate: (date: Date) => void;
  onViewDetails: (postId: string) => void;
  canSchedule: boolean;
  selectionActive?: boolean;
  openDate?: Date | null;
  onOpenDateClose?: () => void;
  timeline?: {
    mode: CalendarPeriod;
    onModeChange: (mode: CalendarPeriod) => void;
    timeZone: string;
    now: Date;
    slots: Map<string, CalendarSlot[]>;
  };
}

function CalendarToolbar({
  mode,
  onModeChange,
  label,
  onToday,
  onPrevious,
  onNext,
}: {
  mode: CalendarPeriod;
  onModeChange: (mode: CalendarPeriod) => void;
  label: string;
  onToday: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { t } = useI18n();

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2.5 sm:px-6">
      <h2 aria-live="polite" className="mr-auto text-lg font-semibold tracking-tight">
        {label}
      </h2>
      <div className="flex items-center rounded-full border border-line p-0.5">
        <Button
          variant="ghost"
          size="icon"
          className="size-7 rounded-full"
          aria-label={mode === "month" ? t("Previous month") : t("Previous week")}
          onClick={onPrevious}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <Button variant="ghost" size="sm" className="h-7 rounded-full px-2.5" onClick={onToday}>
          {t("Today")}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 rounded-full"
          aria-label={mode === "month" ? t("Next month") : t("Next week")}
          onClick={onNext}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
      <SegmentedControl
        options={["month", "week"] as const}
        value={mode}
        onChange={onModeChange}
        label={t("Calendar period")}
        renderOption={(value) => (value === "month" ? t("Month") : t("Week"))}
      />
    </div>
  );
}

function rowsOnDay(postsByDay: Map<string, PostRow[]>, date: Date | undefined): PostRow[] {
  return date ? byTime(postsByDay.get(toLocalDateKey(date)) ?? []) : [];
}

function todayKey(timeline: PostCalendarGridViewProps["timeline"]): string {
  return timeline ? calendarDateKey(timeline.now, timeline.timeZone) : toLocalDateKey(new Date());
}

function useCalendarPeriod(timeline: PostCalendarGridViewProps["timeline"]) {
  const [localMode, setLocalMode] = useState<CalendarPeriod>("month");
  const mode = timeline?.mode ?? localMode;
  function changeMode(next: CalendarPeriod) {
    if (next === mode) return;
    if (timeline) timeline.onModeChange(next);
    else flushSync(() => setLocalMode(next));
  }
  const publishingTimeZone = usePublishingTimeZone();
  return { mode, changeMode, timeZone: timeline?.timeZone ?? publishingTimeZone };
}

function useCalendarFan(openDate: Date | null, onOpenDateClose: (() => void) | undefined) {
  const [fan, setFan] = useState<{ date: Date; origin: FanOrigin } | null>(null);
  const shownFan =
    fan ??
    (openDate
      ? {
          date: openDate,
          origin: { x: window.innerWidth / 2, y: window.innerHeight / 2, width: 60 },
        }
      : null);
  const closeFan = useCallback(() => {
    setFan(null);
    onOpenDateClose?.();
  }, [onOpenDateClose]);
  function openFan(date: Date, element: Element) {
    const box = element.getBoundingClientRect();
    setFan({
      date,
      origin: { x: box.left + box.width / 2, y: box.top + box.height / 2, width: box.width },
    });
  }
  return { shownFan, openFan, closeFan };
}

export const PostCalendarGridView = React.memo(function PostCalendarGridView({
  posts,
  isLoading,
  calendarMonth,
  calendarDays,
  onPrevMonth,
  onNextMonth,
  onToday,
  onWeekNavigate,
  onCellClick,
  onScheduleDate,
  onViewDetails,
  canSchedule,
  selectionActive = false,
  openDate = null,
  onOpenDateClose,
  timeline,
}: PostCalendarGridViewProps) {
  const { t, language } = useI18n();
  const scrollRef = useSmoothScrollContainer();
  const { mode, changeMode, timeZone } = useCalendarPeriod(timeline);
  const dateLabel = useMemo(
    () => new Intl.DateTimeFormat(language, { dateStyle: "full" }),
    [language],
  );
  const monthLabel = useMemo(
    () => new Intl.DateTimeFormat(language, { month: "long", year: "numeric" }),
    [language],
  );
  const shortLabel = useMemo(
    () => new Intl.DateTimeFormat(language, { month: "short", day: "numeric" }),
    [language],
  );
  const weekdayLabel = useMemo(
    () => new Intl.DateTimeFormat(language, { weekday: "short" }),
    [language],
  );
  const timeLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
    [language, timeZone],
  );
  const postsByDay = useMemo(() => {
    const grouped = new Map<string, PostRow[]>();
    for (const row of posts) {
      const key = timeZone ? calendarDateKey(row.date, timeZone) : toLocalDateKey(row.date);
      const rows = grouped.get(key);
      if (rows) rows.push(row);
      else grouped.set(key, [row]);
    }
    return grouped;
  }, [posts, timeZone]);
  const weekDays = useMemo(() => {
    const start = new Date(
      calendarMonth.getFullYear(),
      calendarMonth.getMonth(),
      calendarMonth.getDate() - ((calendarMonth.getDay() + 6) % 7),
    );
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      return {
        date,
        dayNumber: date.getDate(),
        isCurrentMonth: date.getMonth() === calendarMonth.getMonth(),
      };
    });
  }, [calendarMonth]);
  const days = mode === "month" ? calendarDays : weekDays;
  const morphKeys = useMemo(
    () => new Set(weekDays.map((day) => toLocalDateKey(day.date))),
    [weekDays],
  );
  const today = todayKey(timeline);
  const label =
    mode === "month"
      ? monthLabel.format(calendarMonth)
      : `${shortLabel.format(weekDays[0].date)} – ${shortLabel.format(weekDays[6].date)}, ${weekDays[6].date.getFullYear()}`;
  const fanDateLabel = useMemo(
    () => new Intl.DateTimeFormat(language, { weekday: "short", month: "short", day: "numeric" }),
    [language],
  );
  const { shownFan, openFan, closeFan } = useCalendarFan(openDate, onOpenDateClose);
  const fanRows = rowsOnDay(postsByDay, shownFan?.date);
  const formatTime = (date: string) => timeLabel.format(new Date(date));
  const postById = useMemo(() => new Map(posts.map((row) => [row.id, row])), [posts]);
  const renderPostChip = (row: PostRow) => (
    <CalendarPostChip
      key={row.id}
      row={row}
      mode={mode}
      timed={Boolean(timeline)}
      time={formatTime(row.date)}
      onViewDetails={onViewDetails}
    />
  );
  function renderSampleCard(row: PostRow) {
    return (
      <div key={row.id} className="min-h-0 flex-1 overflow-hidden rounded-card border border-line">
        <CalendarCellCard row={row} time={formatTime(row.date)} />
      </div>
    );
  }

  return (
    <TooltipProvider>
      <section
        aria-label={t("Publishing calendar")}
        className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface"
      >
        <CalendarToolbar
          mode={mode}
          onModeChange={changeMode}
          label={label}
          onToday={onToday}
          onPrevious={() => (mode === "month" ? onPrevMonth() : onWeekNavigate(-1))}
          onNext={() => (mode === "month" ? onNextMonth() : onWeekNavigate(1))}
        />
        {!isLoading && posts.length === 0 && (
          <p className="border-b border-line px-4 py-2 text-xs text-ink-3 sm:px-6">
            {t(
              "No posts match this calendar view. Posts appear here only after they are scheduled or published; unscheduled drafts remain in Table and Grid.",
            )}
          </p>
        )}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {timeline && mode !== "month" ? (
            <CalendarTimeGrid
              key={`${mode}:${toLocalDateKey(days[0].date)}:${timeline.timeZone}`}
              days={days}
              posts={posts}
              now={timeline.now}
              timeZone={timeline.timeZone}
              isLoading={isLoading}
              onViewDetails={onViewDetails}
              slots={timeline.slots}
            />
          ) : (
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
                  timeline ? "min-w-0 sm:min-h-160 sm:min-w-196" : "min-h-160 min-w-196",
                )}
              >
                {mode === "month" && (
                  <div className="grid grid-cols-7 border-b border-line">
                    {weekDays.map((day) => (
                      <div
                        key={day.dayNumber}
                        className="px-2.5 py-2 text-xs font-medium text-ink-3"
                      >
                        {weekdayLabel.format(day.date)}
                      </div>
                    ))}
                  </div>
                )}
                <div className="relative flex flex-1 flex-col">
                  <div
                    className={cn(
                      "grid flex-1 grid-cols-7",
                      calendarRowsClass(mode, Boolean(timeline)),
                    )}
                  >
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
                          isLoading={isLoading}
                          morphs={Boolean(timeline) && morphKeys.has(key)}
                          canSchedule={canSchedule}
                          fullDate={dateLabel.format(cell.date)}
                          weekday={weekdayLabel.format(cell.date)}
                          formatTime={formatTime}
                          renderPost={renderPostChip}
                          onCellClick={onCellClick}
                          onOpenDay={openFan}
                          onScheduleDate={onScheduleDate}
                          onViewDetails={onViewDetails}
                        />
                      );
                    })}
                  </div>
                  {isLoading && (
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
                          hasSlots={(date) =>
                            Boolean(timeline?.slots.get(toLocalDateKey(date))?.length)
                          }
                          renderChip={
                            mode === "month" && !timeline ? renderSampleCard : renderPostChip
                          }
                          perDay={mode === "month" && !timeline ? 1 : undefined}
                        />
                      }
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
        {shownFan && fanRows.length > 0 && (
          <CalendarFanRing
            key={toLocalDateKey(shownFan.date)}
            rows={fanRows}
            dateLabel={dateLabel.format(shownFan.date)}
            shortDateLabel={fanDateLabel.format(shownFan.date)}
            timeLabel={formatTime}
            origin={shownFan.origin}
            onClose={closeFan}
            onViewDetails={onViewDetails}
          />
        )}
      </section>
    </TooltipProvider>
  );
});
