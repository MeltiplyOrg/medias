import { AnimatePresence, m } from "motion/react";
import { Button } from "@medias/ui/button";
import { ToolbarButton } from "@medias/ui/toolbar";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import {
  CROSSFADE,
  HOME_SPRING,
  INSTANT,
  MORPH_SPRING,
  type FanShape,
} from "./calendar-fan-motion";
import { CalendarFanFace } from "./calendar-post-card";
import { rowTitle } from "./posts-helpers";
import type { PostRow } from "./types";

const LIFT_SPRING = { type: "spring", stiffness: 420, damping: 20 } as const;
const SLIDE = {
  enter: (direction: number) => ({ x: `${direction * 100}%` }),
  shown: { x: "0%" },
  leave: (direction: number) => ({ x: `${direction * -100}%` }),
};
const FADE = { enter: { opacity: 0 }, shown: { opacity: 1 }, leave: { opacity: 0 } };

interface Travel {
  target: FanShape;
  tucked: FanShape;
  delay: number;
  closing: boolean;
  turned: boolean;
}

function travelMotion({ target, tucked, delay, closing, turned }: Travel, reduced: boolean) {
  if (reduced) {
    return {
      initial: { ...target, opacity: 0 },
      animate: { ...target, opacity: 1 },
      exit: { opacity: 0, pointerEvents: "none" },
      transition: { default: INSTANT, opacity: CROSSFADE },
    } as const;
  }
  return {
    initial: { ...(turned ? target : tucked), scale: 0 },
    animate: closing ? { ...tucked, scale: 0 } : { ...target, scale: 1 },
    exit: { scale: 0, pointerEvents: "none" },
    transition: closing ? HOME_SPRING : { ...MORPH_SPRING, delay },
  } as const;
}

function SlidingFace({
  row,
  art,
  time,
  direction,
}: {
  row: PostRow;
  art: PostRow;
  time: string;
  direction: number;
}) {
  const reduced = useReducedMotionPreference();
  return (
    <AnimatePresence initial={false} custom={direction}>
      <m.span
        key={row.id}
        className="absolute inset-0 block"
        custom={direction}
        variants={reduced ? FADE : SLIDE}
        initial="enter"
        animate="shown"
        exit="leave"
        transition={reduced ? CROSSFADE : MORPH_SPRING}
      >
        <CalendarFanFace row={row} art={art} time={time} />
      </m.span>
    </AnimatePresence>
  );
}

export function CalendarFanCard({
  row,
  art,
  time,
  viewed,
  direction,
  onSelect,
  ...travel
}: Omit<Travel, "turned"> & {
  row: PostRow;
  art: PostRow;
  time: string;
  viewed: boolean;
  direction: number;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const reduced = useReducedMotionPreference();
  return (
    <m.div
      className="pointer-events-auto relative z-10 col-start-1 row-start-1 hover:z-20 focus-within:z-20"
      {...travelMotion({ ...travel, turned: direction !== 0 }, reduced)}
    >
      <m.div
        className="size-full"
        tabIndex={-1}
        whileHover={reduced ? undefined : { y: -10, scale: 1.04 }}
        whileTap={reduced ? undefined : { scale: 0.98 }}
        transition={LIFT_SPRING}
      >
        <ToolbarButton
          render={<Button variant="bare" />}
          data-fan-card=""
          aria-label={`${time} · ${rowTitle(row, t)}`}
          aria-current={viewed || undefined}
          className={cn(
            "relative block size-full overflow-hidden rounded-card border bg-surface p-0 transition-shadow duration-150 starting:shadow-none",
            travel.closing ? "border-line shadow-none" : "shadow-overlay",
            !travel.closing &&
              (viewed
                ? "border-accent ring-2 ring-accent"
                : "border-line-strong hover:border-ink-3"),
          )}
          onClick={onSelect}
        >
          <SlidingFace row={row} art={art} time={time} direction={direction} />
        </ToolbarButton>
      </m.div>
    </m.div>
  );
}
