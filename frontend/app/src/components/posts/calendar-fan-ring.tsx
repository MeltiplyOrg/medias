import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
  const reduced = useReducedMotionPreference();
  const [width, height] = useSyncExternalStore(subscribeToResize, viewportSnapshot)
    .split("x")
    .map(Number);
  const [requestedPage, setPage] = useState(0);
  const [paged, setPaged] = useState(false);
  const [closing, setClosing] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pages = Math.max(1, Math.ceil(rows.length / FAN_PAGE_SIZE));
  const page = Math.min(requestedPage, pages - 1);
  const first = page * FAN_PAGE_SIZE;
  const visible = rows.slice(first, first + FAN_PAGE_SIZE);
  const layout = fanLayout(width, height);
  const slots = fanSlots(rows.length, layout);
  const cardWidth = layout.compact ? 112 : 150;
  const cell = {
    x: origin.x - width / 2,
    y: origin.y - height / 2,
    rotate: 0,
    scale: Math.min(1, origin.width / cardWidth),
    opacity: 0,
  };
  const center = { x: 0, y: 0, rotate: 0, scale: 0.4, opacity: 0 };

  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onClose, CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  function requestClose() {
    if (reduced) onClose();
    else setClosing(true);
  }

  function turn(next: number) {
    if (next < 0 || next >= pages) return;
    setPage(next);
    setPaged(true);
  }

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
            {visible.map((row, index) => {
              const slot = slots[index];
              const target = { ...slot, scale: 1, opacity: 1 };
              return (
                <m.div
                  key={row.id}
                  className="col-start-1 row-start-1 hover:z-10 focus-within:z-10"
                  initial={reduced ? { ...target, opacity: 0 } : paged ? center : cell}
                  animate={closing ? cell : target}
                  exit={{ ...(reduced ? { opacity: 0 } : center), pointerEvents: "none" }}
                  transition={
                    reduced
                      ? { default: INSTANT, opacity: { duration: 0.15 } }
                      : {
                          default: { ...FAN_SPRING, delay: closing ? 0 : index * 0.025 },
                          scale: { ...POP_SPRING, delay: closing ? 0 : index * 0.025 },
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
                      variant="ghost"
                      aria-label={`${timeLabel(row.date)} · ${
                        resolveRowCaption(row) || t("Untitled post")
                      }`}
                      className={cn(
                        "block overflow-hidden rounded-screen border border-line bg-surface p-0 shadow-overlay hover:border-line-strong hover:bg-surface",
                        layout.compact ? "h-36 w-28" : "h-49 w-37.5",
                      )}
                      onClick={() => {
                        onClose();
                        onViewDetails(row.id);
                      }}
                    >
                      <CalendarFanFace row={row} time={timeLabel(row.date)} />
                    </Button>
                  </m.div>
                </m.div>
              );
            })}
          </AnimatePresence>
          <m.div
            className={cn(
              "z-20 col-start-1 row-start-1 flex flex-col items-center gap-1 rounded-screen border border-line bg-surface shadow-overlay",
              layout.compact ? "p-1" : "p-1.5",
            )}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
            animate={closing ? { opacity: 0, scale: 0.6 } : { opacity: 1, scale: 1 }}
            transition={reduced ? { duration: 0.15 } : SETTLE_SPRING}
          >
            <p className="px-1 text-xs font-semibold text-ink" aria-hidden="true">
              {shortDateLabel}
            </p>
            <div className={cn("flex items-center", !layout.compact && "gap-0.5")}>
              <Button
                variant="ghost"
                size="icon"
                className={cn("rounded-full", layout.compact ? "size-9" : "size-11")}
                aria-label={t("Previous posts")}
                disabled={page === 0}
                onClick={() => turn(page - 1)}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
              <Button
                ref={closeRef}
                variant="outline"
                size="icon"
                className="size-11 rounded-full"
                aria-label={t("Close")}
                onClick={requestClose}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className={cn("rounded-full", layout.compact ? "size-9" : "size-11")}
                aria-label={t("Next posts")}
                disabled={page === pages - 1}
                onClick={() => turn(page + 1)}
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <p
              className="px-1 text-(length:--font-size-micro) tabular-nums text-ink-3"
              aria-live="polite"
            >
              {t("{from}–{to} of {total}", {
                from: first + 1,
                to: first + visible.length,
                total: rows.length,
              })}
            </p>
          </m.div>
        </LazyMotion>
      </CenterStageContent>
    </CenterDialog>
  );
}
