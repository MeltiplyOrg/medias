import { useLayoutEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@medias/ui/button";
import { revealEffect } from "@medias/ui/effects";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { cn } from "@medias/ui/utils";
import { useSmoothScrollContainer } from "@/components/layout/smooth-scroll";
import { useI18n } from "@/lib/i18n";
import { byTime, type CalendarPeriod } from "./calendar-dates";
import { CardPlatforms, PostArt } from "./calendar-post-card";
import { SAMPLE_POST_ROWS } from "./post-sample";
import { normalizePostStatus, rowTitle, toLocalDateKey } from "./posts-helpers";
import { StatusBadge } from "./status-badge";
import { publicationStatusPresentation, PUBLICATION_ICON_TONE } from "./status-presentation";
import type { CalendarDayCell, PostRow } from "./types";
import type { CalendarFormats } from "./use-calendar-formats";

const DOTS_PER_DAY = 3;

interface CalendarAgendaProps {
  mode: CalendarPeriod;
  periodKey: string;
  days: CalendarDayCell[];
  weekDays: CalendarDayCell[];
  formats: CalendarFormats;
  postsByDay: Map<string, PostRow[]>;
  today: string;
  openDate: Date | null;
  onOpenDateClose?: () => void;
  isLoading: boolean;
  canSchedule: boolean;
  selectionActive: boolean;
  formatTime: (date: string) => string;
  onScheduleDate: (date: Date) => void;
  onViewDetails: (postId: string) => void;
}

function AgendaRow({
  row,
  time,
  onViewDetails,
}: {
  row: PostRow;
  time: string;
  onViewDetails: (postId: string) => void;
}) {
  const { t } = useI18n();
  const status = normalizePostStatus(row);
  const { tone } = publicationStatusPresentation(status);
  return (
    <Button
      variant="bare"
      data-tone={tone}
      onClick={() => onViewDetails(row.id)}
      className="h-auto w-full min-w-0 justify-start gap-3 whitespace-normal rounded-card border border-line bg-surface p-2 text-left font-normal shadow-card"
    >
      <PostArt row={row} className="size-14 shrink-0 overflow-hidden rounded-control" />
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="line-clamp-2 break-words text-sm font-medium leading-snug">
          {rowTitle(row, t)}
        </span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
          <StatusBadge status={status} />
          <time dateTime={row.date} className="tabular-nums">
            {time}
          </time>
          <span className="ml-auto flex shrink-0 items-center gap-1">
            <CardPlatforms row={row} />
          </span>
        </span>
      </span>
    </Button>
  );
}

function DayPosts({
  rows,
  isLoading,
  announce,
  formatTime,
  onViewDetails,
}: Pick<CalendarAgendaProps, "isLoading" | "formatTime" | "onViewDetails"> & {
  rows: PostRow[];
  announce: boolean;
}) {
  const { t } = useI18n();
  if (isLoading) {
    return (
      <MeasuredSkeleton
        label={t("Loading posts…")}
        announce={announce}
        sample={
          <div className="flex flex-col gap-2">
            {SAMPLE_POST_ROWS.slice(0, 2).map((row) => (
              <AgendaRow
                key={row.id}
                row={row}
                time={formatTime(row.date)}
                onViewDetails={onViewDetails}
              />
            ))}
          </div>
        }
      />
    );
  }
  if (rows.length === 0) return <p className="text-xs text-ink-3">{t("Nothing scheduled")}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {byTime(rows).map((row) => (
        <li key={row.id}>
          <AgendaRow row={row} time={formatTime(row.date)} onViewDetails={onViewDetails} />
        </li>
      ))}
    </ul>
  );
}

function DaySection({
  cell,
  announce,
  ...props
}: CalendarAgendaProps & { cell: CalendarDayCell; announce: boolean }) {
  const { t } = useI18n();
  const key = toLocalDateKey(cell.date);
  const fullDate = props.formats.date.format(cell.date);
  return (
    <section aria-label={fullDate} className="flex min-w-0 flex-col gap-2">
      <header className="flex min-h-11 items-center justify-between gap-2">
        <h3
          aria-current={key === props.today ? "date" : undefined}
          className="min-w-0 text-sm font-semibold text-ink aria-[current=date]:text-accent-ink"
        >
          {fullDate}
        </h3>
        {props.canSchedule && (
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            aria-label={t("Schedule post on {date}", { date: fullDate })}
            onClick={() => props.onScheduleDate(cell.date)}
          >
            <Plus className="size-4" aria-hidden="true" />
          </Button>
        )}
      </header>
      <DayPosts
        rows={props.postsByDay.get(key) ?? []}
        isLoading={props.isLoading}
        announce={announce}
        formatTime={props.formatTime}
        onViewDetails={props.onViewDetails}
      />
    </section>
  );
}

function DayDots({ rows }: { rows: PostRow[] }) {
  return (
    <span className="flex h-1.5 items-center gap-0.5" aria-hidden="true">
      {byTime(rows)
        .slice(0, DOTS_PER_DAY)
        .map((row) => {
          const { tone } = publicationStatusPresentation(normalizePostStatus(row));
          return (
            <span
              key={row.id}
              className={cn("size-1.5 rounded-full bg-current", PUBLICATION_ICON_TONE[tone])}
            />
          );
        })}
    </span>
  );
}

function MonthPicker({
  days,
  weekDays,
  formats,
  postsByDay,
  today,
  selected,
  onSelect,
}: Pick<CalendarAgendaProps, "days" | "weekDays" | "formats" | "postsByDay" | "today"> & {
  selected: string;
  onSelect: (key: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="min-w-0">
      <div className="grid grid-cols-7 pb-1" aria-hidden="true">
        {weekDays.map((day) => (
          <span key={day.dayNumber} className="text-center text-xs font-medium text-ink-3">
            {formats.weekday.format(day.date)}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1">
        {days.map((cell) => {
          const key = toLocalDateKey(cell.date);
          const picked = key === selected;
          return (
            <Button
              key={key}
              variant="ghost"
              aria-label={t("View posts on {date}", { date: formats.date.format(cell.date) })}
              aria-pressed={picked}
              aria-current={key === today ? "date" : undefined}
              onClick={() => onSelect(key)}
              className="h-12 w-full min-w-0 flex-col gap-0.5 p-0 font-normal"
            >
              <span
                className={cn(
                  "flex size-8 items-center justify-center rounded-full text-sm tabular-nums transition-all duration-300 ease-(--ease-spring) motion-reduce:transition-none",
                  !cell.isCurrentMonth && "text-ink-3",
                  key === today && "bg-accent-tint font-semibold text-accent-ink",
                  picked && "scale-110 bg-accent font-semibold text-accent-foreground",
                )}
              >
                {cell.dayNumber}
              </span>
              <DayDots rows={postsByDay.get(key) ?? []} />
            </Button>
          );
        })}
      </div>
    </div>
  );
}

function defaultDay({ days, postsByDay, today, openDate }: CalendarAgendaProps): string {
  const own = days.filter((day) => day.isCurrentMonth).map((day) => toLocalDateKey(day.date));
  const linked = openDate && toLocalDateKey(openDate);
  if (linked && own.includes(linked)) return linked;
  if (own.includes(today)) return today;
  return own.find((key) => postsByDay.has(key)) ?? own[0];
}

function MonthAgenda(props: CalendarAgendaProps) {
  const [picked, setPicked] = useState<{ period: string; key: string } | null>(null);
  const selected = picked?.period === props.periodKey ? picked.key : defaultDay(props);
  const cell = props.days.find((day) => toLocalDateKey(day.date) === selected) ?? props.days[0];
  const listRef = useRef<HTMLDivElement>(null);
  const shown = useRef(selected);
  useLayoutEffect(() => {
    if (shown.current !== selected && listRef.current) revealEffect(listRef.current);
    shown.current = selected;
  }, [selected]);
  return (
    <div className="flex flex-col gap-3 @xl:flex-row @xl:items-start @xl:gap-6">
      <div className="@xl:w-80 @xl:shrink-0">
        <MonthPicker
          {...props}
          selected={selected}
          onSelect={(key) => {
            setPicked({ period: props.periodKey, key });
            props.onOpenDateClose?.();
          }}
        />
      </div>
      <div
        ref={listRef}
        className="min-w-0 flex-1 border-t border-line pt-1 @xl:border-t-0 @xl:pt-0"
      >
        <DaySection {...props} cell={cell} announce />
      </div>
    </div>
  );
}

export function CalendarAgenda(props: CalendarAgendaProps) {
  const scrollRef = useSmoothScrollContainer();
  return (
    <div
      ref={scrollRef}
      className={cn(
        "@container min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-island sm:px-6",
        props.selectionActive && "pb-40",
      )}
    >
      {props.mode === "month" ? (
        <MonthAgenda {...props} />
      ) : (
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 @xl:grid-cols-2">
          {props.weekDays.map((cell, index) => (
            <DaySection
              key={toLocalDateKey(cell.date)}
              {...props}
              cell={cell}
              announce={index === 0}
            />
          ))}
        </div>
      )}
    </div>
  );
}
