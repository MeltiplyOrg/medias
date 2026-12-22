import { Plus } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@medias/ui/tooltip";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { toLocalDateKey } from "./posts-helpers";
import type { CalendarDayCell, PostRow } from "./types";
import type { CalendarPeriod } from "./calendar-dates";
import type { CalendarSlot } from "./calendar-slots";
import { byTime, monthDayEntries } from "./calendar-month-entries";
import { calendarCellClass, calendarEntriesClass } from "./calendar-day-layout";
import { CalendarDayStack } from "./calendar-day-stack";
import { CalendarSlotChip } from "./calendar-chips";

const MONTH_ENTRIES = 3;

export interface CalendarDayProps {
  cell: CalendarDayCell;
  mode: CalendarPeriod;
  now?: Date;
  posts: PostRow[];
  slots: CalendarSlot[];
  postById: ReadonlyMap<string, PostRow>;
  isToday: boolean;
  isLoading: boolean;
  morphs: boolean;
  canSchedule: boolean;
  fullDate: string;
  weekday: string;
  formatTime: (date: string) => string;
  renderPost: (row: PostRow) => React.ReactNode;
  onCellClick?: (date: Date) => void;
  onOpenDay: (date: Date, anchor: Element) => void;
  onScheduleDate: (date: Date) => void;
  onViewDetails: (postId: string) => void;
}

interface SlotCounts {
  filled: number;
  empty: number;
}

function countSlots(slots: CalendarSlot[]): SlotCounts {
  const empty = slots.filter((slot) => !slot.postId).length;
  return { filled: slots.length - empty, empty };
}

function DaySummary({ counts }: { counts: SlotCounts }) {
  const { t } = useI18n();
  return (
    <span
      className="inline-flex items-center gap-1 text-(length:--font-size-micro) sm:hidden"
      aria-label={t("{filled} filled · {empty} unfilled", { ...counts })}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {counts.filled}
      <span className="size-1.5 rounded-full border border-current" aria-hidden="true" />
      {counts.empty}
    </span>
  );
}

function DayNumber(props: CalendarDayProps) {
  const { cell, mode, isToday } = props;
  return (
    <span
      aria-current={isToday ? "date" : undefined}
      className={cn(
        "flex items-center justify-center tabular-nums",
        mode === "month"
          ? "size-5.5 rounded-full text-xs font-medium"
          : "size-7 text-xl font-semibold tracking-tight",
        isToday && (mode === "month" ? "bg-accent text-accent-foreground" : "text-accent"),
        !cell.isCurrentMonth && mode === "month" && "text-ink-3",
      )}
    >
      {cell.dayNumber}
    </span>
  );
}

function openDay({ cell, onCellClick, onOpenDay }: CalendarDayProps, opener: Element) {
  if (onCellClick) return onCellClick(cell.date);
  onOpenDay(cell.date, opener.closest('[role="group"]') ?? opener);
}

function morphAttributes({ cell, morphs }: CalendarDayProps) {
  if (!morphs) return undefined;
  return {
    "data-calendar-date": "",
    style: { "--calendar-date-name": `calendar-date-${toLocalDateKey(cell.date)}` },
  };
}

function useDaySummary({ mode, now, posts, slots, isLoading, fullDate }: CalendarDayProps) {
  const { t } = useI18n();
  const view = t("View posts on {date}", { date: fullDate });
  const summarised =
    Boolean(now) && mode === "month" && !isLoading && (slots.length > 0 || posts.length > 0);
  if (!summarised) return { counts: null, label: view };
  const counts = countSlots(slots);
  return { counts, label: `${view} · ${t("{filled} filled · {empty} unfilled", { ...counts })}` };
}

function DayOpener(props: CalendarDayProps) {
  const { cell, mode, now, isToday } = props;
  const month = mode === "month";
  const { counts, label } = useDaySummary(props);
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-current={isToday ? "date" : undefined}
      onClick={(event) => openDay(props, event.currentTarget)}
      {...morphAttributes(props)}
      className={cn(
        "tabular-nums",
        !month && "size-7 text-xl font-semibold tracking-tight",
        month && !now && "size-5.5 rounded-full text-xs font-medium",
        month &&
          now &&
          "h-auto min-h-16 w-full flex-col gap-1 rounded-control px-0 py-2 text-xs font-medium sm:size-5.5 sm:min-h-0 sm:rounded-full sm:p-0",
        isToday && (month ? "bg-accent text-accent-foreground hover:bg-accent/90" : "text-accent"),
        !cell.isCurrentMonth && month && "text-ink-3",
      )}
    >
      {cell.dayNumber}
      {counts && <DaySummary counts={counts} />}
    </Button>
  );
}

function ScheduleDayButton({ cell, mode, fullDate, onScheduleDate }: CalendarDayProps) {
  const { t } = useI18n();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            "ml-auto size-6",
            mode === "month" &&
              "opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/day:opacity-100 group-focus-within/day:opacity-100 focus-visible:opacity-100",
          )}
          aria-label={t("Schedule post on {date}", { date: fullDate })}
          onClick={() => onScheduleDate(cell.date)}
        >
          <Plus className="size-3.25" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{t("Schedule post for this date")}</TooltipContent>
    </Tooltip>
  );
}

function TimelineMonthEntries({ cell, now, posts, slots, postById, ...props }: CalendarDayProps) {
  const { t } = useI18n();
  const entries = monthDayEntries(slots, posts, postById);
  return (
    <>
      {entries
        .slice(0, MONTH_ENTRIES)
        .map((entry) =>
          entry.row ? (
            props.renderPost(entry.row)
          ) : (
            <CalendarSlotChip key={entry.slot.instant} slot={entry.slot} now={now} />
          ),
        )}
      {entries.length > MONTH_ENTRIES && (
        <Button
          variant="ghost"
          size="sm"
          className="h-5 justify-start px-1.5 text-(length:--font-size-micro) font-normal text-ink-2"
          onClick={() => props.onCellClick?.(cell.date)}
        >
          {t("+{count} more", { count: entries.length - MONTH_ENTRIES })}
        </Button>
      )}
    </>
  );
}

function DayStackEntry({ cell, posts, fullDate, formatTime, ...props }: CalendarDayProps) {
  const stacked = byTime(posts);
  if (stacked.length === 0) return null;
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", !cell.isCurrentMonth && "opacity-60")}>
      <CalendarDayStack
        rows={stacked}
        time={formatTime(stacked[0].date)}
        dateLabel={fullDate}
        onOpen={(event) =>
          stacked.length > 1
            ? props.onOpenDay(cell.date, event.currentTarget)
            : props.onViewDetails(stacked[0].id)
        }
      />
    </div>
  );
}

function DayEntries(props: CalendarDayProps) {
  const { mode, now, posts, renderPost } = props;
  const { t } = useI18n();
  if (mode !== "week")
    return now ? <TimelineMonthEntries {...props} /> : <DayStackEntry {...props} />;
  if (posts.length > 0) return posts.map((row) => renderPost(row));
  return <p className="p-1 text-xs text-ink-3">{t("Nothing scheduled")}</p>;
}

export function CalendarDay(props: CalendarDayProps) {
  const { cell, mode, now, posts, slots, isLoading, canSchedule, fullDate } = props;
  const { t } = useI18n();
  const opensDate = Boolean(props.onCellClick) || posts.length > 0;
  return (
    <div
      role="group"
      aria-label={fullDate}
      className={cn(
        "group/day relative",
        calendarCellClass(mode, Boolean(now)),
        mode === "month" && !cell.isCurrentMonth && "bg-inset",
      )}
    >
      <div
        className={cn("flex items-center gap-1.5", mode === "week" && "border-b border-line p-2.5")}
      >
        {opensDate ? <DayOpener {...props} /> : <DayNumber {...props} />}
        {mode === "week" && <span className="text-xs text-ink-3">{props.weekday}</span>}
        {canSchedule && <ScheduleDayButton {...props} />}
      </div>
      <div className={calendarEntriesClass(mode, Boolean(now))}>
        {now && mode === "month" && !isLoading && slots.length > 0 && (
          <p className="px-1 text-(length:--font-size-micro) text-ink-3">
            {t("{filled} filled · {empty} unfilled", { ...countSlots(slots) })}
          </p>
        )}
        {!isLoading && <DayEntries {...props} />}
      </div>
    </div>
  );
}
