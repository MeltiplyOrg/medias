import React, { useCallback, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@medias/ui/button";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { TooltipProvider } from "@medias/ui/tooltip";
import { useI18n } from "@/lib/i18n";
import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { toLocalDateKey } from "./posts-helpers";
import type { PostRow, CalendarDayCell } from "./types";
import { byTime, calendarDateKey, type CalendarPeriod } from "./calendar-dates";
import { useChoicePreference } from "@/lib/use-view-preference";
import { CalendarAgenda } from "./calendar-agenda";
import { CalendarPostChip } from "./calendar-chips";
import { CalendarMonthGrid } from "./calendar-month-grid";
import { useCalendarFormats } from "./use-calendar-formats";
import { useCompactCalendar } from "./use-compact-calendar";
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
  viewingPostId?: string | null;
  onCloseViewing?: () => void;
  composing?: boolean;
  onShowDayPosts?: (postIds: string[]) => void;
  dayArt?: ReadonlyMap<string, PostRow>;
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
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3 py-2 sm:px-6 sm:py-2.5 short:py-1">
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
        fill
        className="w-full @lg:w-auto"
        renderOption={(value) => (value === "month" ? t("Month") : t("Week"))}
      />
    </div>
  );
}

function rowsOnDay(postsByDay: Map<string, PostRow[]>, date: Date | undefined): PostRow[] {
  return date ? byTime(postsByDay.get(toLocalDateKey(date)) ?? []) : [];
}

const CALENDAR_PERIODS: readonly CalendarPeriod[] = ["month", "week"];

function useCalendarPeriod() {
  const [mode, setMode] = useChoicePreference<CalendarPeriod>(
    "calendar-period",
    CALENDAR_PERIODS,
    "month",
  );
  function changeMode(next: CalendarPeriod) {
    if (next !== mode) flushSync(() => setMode(next));
  }
  return { mode, changeMode };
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
  onShowDayPosts,
  dayArt,
  canSchedule,
  selectionActive = false,
  openDate = null,
  onOpenDateClose,
  viewingPostId = null,
  onCloseViewing,
  composing = false,
}: PostCalendarGridViewProps) {
  const { t, language } = useI18n();
  const { mode, changeMode } = useCalendarPeriod();
  const timeZone = usePublishingTimeZone();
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
  const today = toLocalDateKey(new Date());
  const label =
    mode === "month"
      ? formats.month.format(calendarMonth)
      : `${formats.short.format(weekDays[0].date)} – ${formats.short.format(weekDays[6].date)}, ${weekDays[6].date.getFullYear()}`;
  const { shownFan, leaving, openFan, closeFan, clearLeaving } = useCalendarFan(
    openDate,
    onOpenDateClose,
  );
  const fanRows = rowsOnDay(postsByDay, shownFan?.date);
  const sectionRef = useRef<HTMLElement>(null);
  const compact = useCompactCalendar(sectionRef);
  const fan = compact || composing || fanRows.length === 0 ? null : shownFan;
  const formatTime = (date: string) => formats.time.format(new Date(date));
  const renderPostChip = (row: PostRow) => (
    <CalendarPostChip
      key={row.id}
      row={row}
      mode={mode}
      time={formatTime(row.date)}
      onViewDetails={onViewDetails}
    />
  );
  return (
    <TooltipProvider>
      <section
        ref={sectionRef}
        aria-label={t("Publishing calendar")}
        className="@container flex min-h-0 min-w-0 flex-1 flex-col bg-surface"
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
            {t("Unscheduled drafts remain in Table and Grid.")}
          </p>
        )}
        {compact ? (
          <CalendarAgenda
            mode={mode}
            periodKey={label}
            days={days}
            weekDays={weekDays}
            formats={formats}
            postsByDay={postsByDay}
            today={today}
            openDate={openDate}
            onOpenDateClose={onOpenDateClose}
            isLoading={isLoading}
            canSchedule={canSchedule}
            selectionActive={selectionActive}
            formatTime={formatTime}
            onScheduleDate={onScheduleDate}
            onViewDetails={onViewDetails}
          />
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <CalendarMonthGrid
              days={days}
              weekDays={weekDays}
              mode={mode}
              formats={formats}
              postsByDay={postsByDay}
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
          </div>
        )}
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
            onShowPosts={onShowDayPosts}
            art={dayArt}
          />
        )}
      </section>
    </TooltipProvider>
  );
});
