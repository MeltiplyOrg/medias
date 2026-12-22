import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { AnimatePresence, domAnimation, LazyMotion, m } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@medias/ui/button";
import { CenterDialog, CenterStageContent } from "@medias/ui/center-dialog";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { fanLayout, fanSlots, FAN_PAGE_SIZE } from "./calendar-fan-geometry";
import { CalendarFanFace } from "./calendar-post-card";
import { resolveRowCaption } from "./posts-helpers";
import type { PostRow } from "./types";

const FAN_SPRING = { type: "spring", stiffness: 220, damping: 18 } as const;
const LIFT_SPRING = { type: "spring", stiffness: 420, damping: 20 } as const;
const POP_SPRING = { type: "spring", stiffness: 420, damping: 22 } as const;
const SETTLE_SPRING = { type: "spring", stiffness: 280, damping: 22 } as const;
const INSTANT = { duration: 0 } as const;
const CLOSE_MS = 260;
const CENTER = { x: 0, y: 0, rotate: 0, scale: 0.4, opacity: 0 };

export interface FanOrigin {
  x: number;
  y: number;
  width: number;
}

function subscribeToResize(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function viewportSnapshot(): string {
  return `${window.innerWidth}x${window.innerHeight}`;
}

type FanPose = {
  x: number;
  y: number;
  rotate: number;
  scale: number;
  opacity: number;
};

function FanCard({
  row,
  time,
  compact,
  target,
  from,
  home,
  delay,
  closing,
  onSelect,
}: {
  row: PostRow;
  time: string;
  compact: boolean;
  target: FanPose;
  from: FanPose;
  home: FanPose;
  delay: number;
  closing: boolean;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const reduced = useReducedMotionPreference();
  const stagger = closing ? 0 : delay;
  return (
    <m.div
      className="col-start-1 row-start-1 hover:z-10 focus-within:z-10"
      initial={reduced ? { ...target, opacity: 0 } : from}
      animate={closing ? home : target}
      exit={{ ...(reduced ? { opacity: 0 } : CENTER), pointerEvents: "none" }}
      transition={
        reduced
          ? { default: INSTANT, opacity: { duration: 0.15 } }
          : {
              default: { ...FAN_SPRING, delay: stagger },
              scale: { ...POP_SPRING, delay: stagger },
              opacity: { duration: closing ? CLOSE_MS / 1000 : 0.18 },
            }
      }
    >
      <m.div
        whileHover={reduced ? undefined : { y: -22, scale: 1.06 }}
        whileTap={reduced ? undefined : { scale: 0.98 }}
        transition={LIFT_SPRING}
      >
        <Button
          variant="bare"
          aria-label={`${time} · ${resolveRowCaption(row) || t("Untitled post")}`}
          className={cn(
            "block overflow-hidden rounded-screen border border-line bg-surface p-0 shadow-overlay hover:border-line-strong",
            compact ? "h-36 w-28" : "h-49 w-37.5",
          )}
          onClick={onSelect}
        >
          <CalendarFanFace row={row} time={time} />
        </Button>
      </m.div>
    </m.div>
  );
}

function FanHub({
  compact,
  closing,
  dateLabel,
  page,
  pages,
  range,
  closeRef,
  onTurn,
  onClose,
}: {
  compact: boolean;
  closing: boolean;
  dateLabel: string;
  page: number;
  pages: number;
  range: { from: number; to: number; total: number };
  closeRef: RefObject<HTMLButtonElement | null>;
  onTurn: (page: number) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const reduced = useReducedMotionPreference();
  const turnClass = cn("rounded-full", compact ? "size-9" : "size-11");
  return (
    <m.div
      className={cn(
        "z-20 col-start-1 row-start-1 flex flex-col items-center gap-1 rounded-screen border border-line bg-surface shadow-overlay",
        compact ? "p-1" : "p-1.5",
      )}
      initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
      animate={closing ? { opacity: 0, scale: 0.6 } : { opacity: 1, scale: 1 }}
      transition={reduced ? { duration: 0.15 } : SETTLE_SPRING}
    >
      <p className="px-1 text-xs font-semibold text-ink" aria-hidden="true">
        {dateLabel}
      </p>
      <div className={cn("flex items-center", !compact && "gap-0.5")}>
        <Button
          variant="ghost"
          size="icon"
          className={turnClass}
          aria-label={t("Previous posts")}
          disabled={page === 0}
          onClick={() => onTurn(page - 1)}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <Button
          ref={closeRef}
          variant="outline"
          size="icon"
          className="size-11 rounded-full"
          aria-label={t("Close")}
          onClick={onClose}
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className={turnClass}
          aria-label={t("Next posts")}
          disabled={page === pages - 1}
          onClick={() => onTurn(page + 1)}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <p
        className="px-1 text-(length:--font-size-micro) tabular-nums text-ink-3"
        aria-live="polite"
      >
        {t("{from}–{to} of {total}", range)}
      </p>
    </m.div>
  );
}

function useViewportSize() {
  return useSyncExternalStore(subscribeToResize, viewportSnapshot).split("x").map(Number);
}

function cellPose(
  origin: FanOrigin,
  viewport: { width: number; height: number },
  cardWidth: number,
): FanPose {
  return {
    x: origin.x - viewport.width / 2,
    y: origin.y - viewport.height / 2,
    rotate: 0,
    scale: Math.min(1, origin.width / cardWidth),
    opacity: 0,
  };
}

function useFanPaging(total: number) {
  const [requestedPage, setPage] = useState(0);
  const [paged, setPaged] = useState(false);
  const pages = Math.max(1, Math.ceil(total / FAN_PAGE_SIZE));
  const page = Math.min(requestedPage, pages - 1);
  function turn(next: number) {
    if (next < 0 || next >= pages) return;
    setPage(next);
    setPaged(true);
  }
  return { page, pages, paged, turn };
}

function useFanClose(onClose: () => void) {
  const reduced = useReducedMotionPreference();
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onClose, CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  function requestClose() {
    if (reduced) onClose();
    else setClosing(true);
  }

  return { closing, requestClose };
}

export function CalendarFanRing({
  rows,
  dateLabel,
  shortDateLabel,
  timeLabel,
  origin,
  onClose,
  onViewDetails,
}: {
  rows: PostRow[];
  dateLabel: string;
  shortDateLabel: string;
  timeLabel: (date: string) => string;
  origin: FanOrigin;
  onClose: () => void;
  onViewDetails: (postId: string) => void;
}) {
  const { t } = useI18n();
  const [width, height] = useViewportSize();
  const { page, pages, paged, turn } = useFanPaging(rows.length);
  const closeRef = useRef<HTMLButtonElement>(null);
  const { closing, requestClose } = useFanClose(onClose);
  const first = page * FAN_PAGE_SIZE;
  const visible = rows.slice(first, first + FAN_PAGE_SIZE);
  const layout = fanLayout(width, height);
  const slots = fanSlots(rows.length, layout);
  const cell = cellPose(origin, { width, height }, layout.compact ? 112 : 150);
  return (
    <CenterDialog
      open
      onOpenChange={(open) => {
        if (!open) requestClose();
      }}
    >
      <CenterStageContent
        title={t("Posts for {date}", { date: dateLabel })}
        initialFocus={() => closeRef.current}
        className={layout.compact ? "h-130 w-full max-w-120" : "h-155 w-155"}
        backdropClassName={cn("transition-opacity duration-200", closing && "opacity-0")}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") turn(page - 1);
          if (event.key === "ArrowRight") turn(page + 1);
        }}
      >
        <LazyMotion features={domAnimation} strict>
          <AnimatePresence initial>
            {visible.map((row, index) => (
              <FanCard
                key={row.id}
                row={row}
                time={timeLabel(row.date)}
                compact={layout.compact}
                target={{ ...slots[index], scale: 1, opacity: 1 }}
                from={paged ? CENTER : cell}
                home={cell}
                delay={index * 0.025}
                closing={closing}
                onSelect={() => {
                  onClose();
                  onViewDetails(row.id);
                }}
              />
            ))}
          </AnimatePresence>
          <FanHub
            compact={layout.compact}
            closing={closing}
            dateLabel={shortDateLabel}
            page={page}
            pages={pages}
            range={{ from: first + 1, to: first + visible.length, total: rows.length }}
            closeRef={closeRef}
            onTurn={turn}
            onClose={requestClose}
          />
        </LazyMotion>
      </CenterStageContent>
    </CenterDialog>
  );
}
