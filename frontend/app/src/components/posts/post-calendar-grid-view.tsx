import React, { useCallback, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@medias/ui/button";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { TooltipProvider } from "@medias/ui/tooltip";
import { useI18n } from "@/lib/i18n";
import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { toLocalDateKey } from "./posts-helpers";
import type { PostRow, CalendarDayCell } from "./types";
import { CalendarTimeGrid } from "./calendar-time-grid";
import { calendarDateKey, type CalendarPeriod } from "./calendar-dates";
import type { CalendarSlot } from "./calendar-slots";
import { byTime } from "./calendar-month-entries";
import { CalendarPostChip } from "./calendar-chips";
import { CalendarMonthGrid } from "./calendar-month-grid";
import { useCalendarFormats } from "./use-calendar-formats";
import type { FanOrigin } from "./calendar-fan-geometry";
import { CalendarFanRing } from "./calendar-fan-ring";
import { CalendarCellFace } from "./calendar-post-card";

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
  viewingPostId?: string | null;
  onCloseViewing?: () => void;
  composing?: boolean;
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

interface OpenFan {
  date: Date;
  origin: FanOrigin;
  anchor: Element | null;
}

function useCalendarFan(openDate: Date | null, onOpenDateClose: (() => void) | undefined) {
  const [fan, setFan] = useState<OpenFan | null>(null);
  const [leaving, setLeaving] = useState<string[]>([]);
  const shownFan =
    fan ??
    (openDate
      ? {
          date: openDate,
          origin: { x: window.innerWidth / 2, y: window.innerHeight / 2, width: 60, height: 60 },
          anchor: null,
        }
      : null);
  const clearLeaving = useCallback(() => setLeaving([]), []);
  const closeFan = useCallback(() => {
    setFan(null);
    setLeaving([]);
    onOpenDateClose?.();
  }, [onOpenDateClose]);
  function openFan(date: Date, element: Element) {
    const key = toLocalDateKey(date);
    const shownKey = shownFan ? toLocalDateKey(shownFan.date) : null;
    if (key === shownKey) return;
    const { left, top, width, height } = element.getBoundingClientRect();
    if (shownKey) setLeaving((keys) => [...keys.filter((other) => other !== key), shownKey]);
    setFan({
      date,
      origin: { x: left + width / 2, y: top + height / 2, width, height },
      anchor: element,
    });
  }
  return { shownFan, leaving, openFan, closeFan, clearLeaving };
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
  viewingPostId = null,
  onCloseViewing,
  composing = false,
  timeline,
}: PostCalendarGridViewProps) {
  const { t, language } = useI18n();
  const { mode, changeMode, timeZone } = useCalendarPeriod(timeline);
  const formats = useCalendarFormats(language, timeZone);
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
  const today = todayKey(timeline);
  const label =
    mode === "month"
      ? formats.month.format(calendarMonth)
      : `${formats.short.format(weekDays[0].date)} – ${formats.short.format(weekDays[6].date)}, ${weekDays[6].date.getFullYear()}`;
  const { shownFan, leaving, openFan, closeFan, clearLeaving } = useCalendarFan(
    openDate,
    onOpenDateClose,
  );
  const fanRows = rowsOnDay(postsByDay, shownFan?.date);
  const fan = composing || fanRows.length === 0 ? null : shownFan;
  const formatTime = (date: string) => formats.time.format(new Date(date));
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
        {!timeline && !isLoading && posts.length === 0 && (
          <p className="border-b border-line px-4 py-2 text-xs text-ink-3 sm:px-6">
            {t("Unscheduled drafts remain in Table and Grid.")}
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
            <CalendarMonthGrid
              days={days}
              weekDays={weekDays}
              mode={mode}
              formats={formats}
              timeline={timeline}
              postsByDay={postsByDay}
              postById={postById}
              today={today}
              liftedDays={fan ? [toLocalDateKey(fan.date), ...leaving] : []}
              isLoading={isLoading}
              canSchedule={canSchedule}
              selectionActive={selectionActive}
              formatTime={formatTime}
              renderPost={renderPostChip}
              onCellClick={onCellClick}
              onOpenDay={openFan}
              onScheduleDate={onScheduleDate}
              onViewDetails={onViewDetails}
            />
          )}
        </div>
        {fan && (
          <CalendarFanRing
            dateKey={toLocalDateKey(fan.date)}
            anchor={fan.anchor}
            onLanded={clearLeaving}
            rows={fanRows}
            dateLabel={formats.date.format(fan.date)}
            shortDateLabel={formats.fanDate.format(fan.date)}
            timeLabel={formatTime}
            origin={fan.origin}
            viewingPostId={viewingPostId}
            onCloseViewing={onCloseViewing}
            cellFace={<CalendarCellFace rows={fanRows} formatTime={formatTime} />}
            onClose={closeFan}
            onViewDetails={onViewDetails}
          />
        )}
      </section>
    </TooltipProvider>
  );
});
