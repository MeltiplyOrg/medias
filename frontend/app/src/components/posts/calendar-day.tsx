import { Plus } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@medias/ui/tooltip";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import type { CalendarDayCell, PostRow } from "./types";
import { byTime, type CalendarPeriod } from "./calendar-dates";
import { calendarCellClass, calendarEntriesClass } from "./calendar-day-layout";
import { CalendarDayStack } from "./calendar-day-stack";

export interface CalendarDayProps {
  cell: CalendarDayCell;
  mode: CalendarPeriod;
  posts: PostRow[];
  isToday: boolean;
  isLoading: boolean;
  lifted: boolean;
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

function dayAnchor(opener: Element): Element {
  const day = opener.closest('[role="group"]');
  return day?.querySelector("[data-day-card]") ?? day ?? opener;
}

function openDay({ cell, onCellClick, onOpenDay }: CalendarDayProps, opener: Element) {
  if (onCellClick) return onCellClick(cell.date);
  onOpenDay(cell.date, dayAnchor(opener));
}

function DayOpener(props: CalendarDayProps) {
  const { cell, mode, isToday, fullDate } = props;
  const { t } = useI18n();
  const month = mode === "month";
  return (
    <Button
      variant="ghost"
      size="icon"
      data-day-fan={props.onCellClick || mode !== "month" ? undefined : ""}
      aria-label={t("View posts on {date}", { date: fullDate })}
      aria-current={isToday ? "date" : undefined}
      onClick={(event) => openDay(props, event.currentTarget)}
      className={cn(
        "tabular-nums",
        !month && "size-7 text-xl font-semibold tracking-tight",
        month && "size-5.5 rounded-full text-xs font-medium",
        isToday && (month ? "bg-accent text-accent-foreground hover:bg-accent/90" : "text-accent"),
        !cell.isCurrentMonth && month && "text-ink-3",
      )}
    >
      {cell.dayNumber}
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

function DayStackEntry({ cell, posts, fullDate, formatTime, ...props }: CalendarDayProps) {
  const stacked = byTime(posts);
  if (stacked.length === 0) return null;
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", !cell.isCurrentMonth && "opacity-60")}>
      <CalendarDayStack
        rows={stacked}
        formatTime={formatTime}
        dateLabel={fullDate}
        lifted={props.lifted}
        onOpen={(event) =>
          stacked.length > 1
            ? props.onOpenDay(cell.date, dayAnchor(event.currentTarget))
            : props.onViewDetails(stacked[0].id)
        }
      />
    </div>
  );
}

function DayEntries(props: CalendarDayProps) {
  const { mode, posts, renderPost } = props;
  const { t } = useI18n();
  if (mode !== "week") return <DayStackEntry {...props} />;
  if (posts.length > 0) return posts.map((row) => renderPost(row));
  return <p className="p-1 text-xs text-ink-3">{t("Nothing scheduled")}</p>;
}

export function CalendarDay(props: CalendarDayProps) {
  const { cell, mode, posts, isLoading, canSchedule, fullDate } = props;
  const opensDate = Boolean(props.onCellClick) || posts.length > 0;
  return (
    <div
      role="group"
      aria-label={fullDate}
      className={cn(
        "group/day relative",
        calendarCellClass(mode),
        mode === "month" && !cell.isCurrentMonth && "bg-inset",
      )}
    >
      {props.isToday && (
        <span
          aria-hidden="true"
          data-today-outline=""
          className="pointer-events-none absolute inset-0 z-10 rounded-card border-2 border-accent"
        />
      )}
      <div
        className={cn("flex items-center gap-1.5", mode === "week" && "border-b border-line p-2.5")}
      >
        {opensDate ? <DayOpener {...props} /> : <DayNumber {...props} />}
        {mode === "week" && <span className="text-xs text-ink-3">{props.weekday}</span>}
        {canSchedule && <ScheduleDayButton {...props} />}
      </div>
      <div className={calendarEntriesClass(mode)}>{!isLoading && <DayEntries {...props} />}</div>
    </div>
  );
}
