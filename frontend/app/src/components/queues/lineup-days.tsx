import { useEffect, useState } from "react";
import { parseDate } from "@internationalized/date";
import { domAnimation, LazyMotion, m } from "motion/react";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { useI18n } from "@/lib/i18n";
import { LineupRail, LineupRow } from "./lineup-row";
import { upcomingEntry, type LineupDay } from "./queue-lineup-model";

const RISE = { type: "spring", stiffness: 460, damping: 30 } as const;
const INSTANT = { duration: 0 } as const;
const STAGGER = 0.04;
const MAX_STAGGERED = 8;

function useShownAfterMount(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return shown;
}

function useDayTitle(todayKey: string) {
  const { t, language } = useI18n();
  const format = new Intl.DateTimeFormat(language, {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
  const tomorrowKey = parseDate(todayKey).add({ days: 1 }).toString();
  const yesterdayKey = parseDate(todayKey).subtract({ days: 1 }).toString();
  return (day: LineupDay): string => {
    if (day.key === todayKey) return t("Today");
    if (day.key === tomorrowKey) return t("Tomorrow");
    if (day.key === yesterdayKey) return t("Yesterday");
    return format.format(day.date);
  };
}

export function LineupDays({
  days,
  todayKey,
  now,
  onOpen,
  onAdd,
}: {
  days: readonly LineupDay[];
  todayKey: string;
  now: Date;
  onOpen: (postId: string) => void;
  onAdd?: () => void;
}) {
  const reducedMotion = useReducedMotionPreference();
  const shown = useShownAfterMount() || reducedMotion;
  const title = useDayTitle(todayKey);
  const next = upcomingEntry(days, now, true);
  const free = upcomingEntry(days, now, false);
  return (
    <LazyMotion features={domAnimation} strict>
      {days.map((day, order) => (
        <m.section
          key={day.key}
          aria-label={title(day)}
          initial={false}
          animate={shown ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
          transition={
            reducedMotion ? INSTANT : { ...RISE, delay: Math.min(order, MAX_STAGGERED) * STAGGER }
          }
        >
          <div className="flex gap-2 sm:gap-3">
            <span className="w-11 shrink-0" />
            <LineupRail />
            <h3 className="pt-4 pb-1 text-xs font-semibold text-ink-2">{title(day)}</h3>
          </div>
          <ol>
            {day.entries.map((entry) => (
              <LineupRow
                key={entry.row?.id ?? entry.instant}
                entry={entry}
                next={entry === next}
                onOpen={onOpen}
                onAdd={entry === free ? onAdd : undefined}
              />
            ))}
          </ol>
        </m.section>
      ))}
    </LazyMotion>
  );
}
