import { fromDate, getDayOfWeek } from "@internationalized/date";
import { Pencil } from "lucide-react";
import { Button } from "@medias/ui/button";
import { SectionCard } from "@medias/ui/section-card";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import type { PublishingQueue } from "@/types";
import { queueWallTime } from "./queue-lineup-model";
import { WEEK_ORDER, weekdayNames } from "./queue-weekdays";

const SHOWN_TIMES = 4;

function RhythmDay({ name, times, today }: { name: string; times: string[]; today: boolean }) {
  return (
    <li
      aria-current={today ? "date" : undefined}
      className={cn(
        "flex min-w-0 flex-col items-center gap-1 rounded-control py-2",
        today && "bg-accent-tint",
      )}
    >
      <span
        className={cn(
          "text-(length:--font-size-micro) font-medium",
          today ? "text-accent" : "text-ink-3",
        )}
      >
        {name}
      </span>
      {times.slice(0, SHOWN_TIMES).map((time) => (
        <span key={time} className="text-xs font-medium tabular-nums text-ink">
          {time}
        </span>
      ))}
      {times.length > SHOWN_TIMES && (
        <span className="text-(length:--font-size-micro) text-ink-3">
          +{times.length - SHOWN_TIMES}
        </span>
      )}
      {times.length === 0 && <span aria-hidden="true" className="my-1.75 h-0.5 w-3 bg-line" />}
    </li>
  );
}

export function QueueRhythm({
  queue,
  now,
  onEdit,
}: {
  queue: PublishingQueue;
  now: Date;
  onEdit?: () => void;
}) {
  const { t, language } = useI18n();
  const names = weekdayNames(language, "short");
  const today = getDayOfWeek(fromDate(now, queue.timezone), "en-US");
  const time = queueWallTime(now.toISOString(), queue.timezone);
  return (
    <SectionCard
      title={t("Weekly slots")}
      description={
        <>
          {queue.timezone} · <time dateTime={now.toISOString()}>{time}</time>
        </>
      }
      actions={
        onEdit && (
          <Button variant="outline" size="sm" className="gap-1.5" onClick={onEdit}>
            <Pencil className="size-3.5" aria-hidden="true" />
            {t("Edit Queue")}
          </Button>
        )
      }
    >
      <div className="@container">
        <ol className="grid grid-cols-4 gap-1 @2xs:grid-cols-7">
          {WEEK_ORDER.map((weekday) => (
            <RhythmDay
              key={weekday}
              name={names[weekday]}
              today={weekday === today}
              times={queue.slots
                .filter((slot) => slot.weekday === weekday)
                .map((slot) => slot.time)
                .sort()}
            />
          ))}
        </ol>
      </div>
    </SectionCard>
  );
}
