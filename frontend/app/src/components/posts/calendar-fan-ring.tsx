import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { AnimatePresence, domAnimation, LazyMotion, m, useIsPresent } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@medias/ui/button";
import { CenterDialog, CenterStageContent } from "@medias/ui/center-dialog";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { fanPageSize, fanPlan, type FanOrigin } from "./calendar-fan-geometry";
import { CalendarFanFace } from "./calendar-post-card";
import { rowTitle } from "./posts-helpers";
import type { PostRow } from "./types";

const MORPH_SPRING = { type: "spring", visualDuration: 0.38, bounce: 0.18 } as const;
const HOME_SPRING = { type: "spring", visualDuration: 0.3, bounce: 0 } as const;
const LIFT_SPRING = { type: "spring", stiffness: 420, damping: 20 } as const;
const INSTANT = { duration: 0 } as const;
const CROSSFADE = { duration: 0.15 } as const;
const CLOSE_MS = 340;
const SLIDE = {
  enter: (direction: number) => ({ x: `${direction * 100}%` }),
  shown: { x: "0%" },
  leave: (direction: number) => ({ x: `${direction * -100}%` }),
};
const FADE = { enter: { opacity: 0 }, shown: { opacity: 1 }, leave: { opacity: 0 } };
const HUB_WIDTH = 144;
const MIN_ROOM_BESIDE_DRAWER = 360;
const KEEPS_FAN =
  "[data-stage-dialog], [data-side-dialog], [data-day-fan], [data-island], [data-devbox], [role=dialog], [role=alertdialog], [role=menu], [role=listbox]";

function subscribeToResize(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function viewportSnapshot(): string {
  return `${window.innerWidth}x${window.innerHeight}`;
}

type FanShape = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotate: number;
};

function FanCard({
  row,
  time,
  target,
  tucked,
  delay,
  closing,
  viewed,
  turned,
  direction,
  onSelect,
}: {
  row: PostRow;
  time: string;
  target: FanShape;
  tucked: FanShape;
  delay: number;
  closing: boolean;
  viewed: boolean;
  turned: boolean;
  direction: number;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const reduced = useReducedMotionPreference();
  return (
    <m.div
      className="pointer-events-auto relative z-10 col-start-1 row-start-1 hover:z-20 focus-within:z-20"
      initial={
        reduced
          ? { ...target, opacity: 0 }
          : turned
            ? { ...target, scale: 0 }
            : { ...tucked, scale: 0 }
      }
      animate={
        reduced
          ? { ...target, opacity: 1 }
          : closing
            ? { ...tucked, scale: 0 }
            : { ...target, scale: 1 }
      }
      exit={{ ...(reduced ? { opacity: 0 } : { scale: 0 }), pointerEvents: "none" }}
      transition={
        reduced
          ? { default: INSTANT, opacity: CROSSFADE }
          : closing
            ? HOME_SPRING
            : { ...MORPH_SPRING, delay }
      }
    >
      <m.div
        className="size-full"
        whileHover={reduced ? undefined : { y: -10, scale: 1.04 }}
        whileTap={reduced ? undefined : { scale: 0.98 }}
        transition={LIFT_SPRING}
      >
        <Button
          variant="bare"
          aria-label={`${time} · ${rowTitle(row, t)}`}
          aria-current={viewed || undefined}
          className={cn(
            "relative block size-full overflow-hidden rounded-card border bg-surface p-0 transition-shadow duration-150 starting:shadow-none",
            closing ? "border-line shadow-none" : "shadow-overlay",
            !closing &&
              (viewed
                ? "border-accent ring-2 ring-accent"
                : "border-line-strong hover:border-ink-3"),
          )}
          onClick={onSelect}
        >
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
              <CalendarFanFace row={row} time={time} />
            </m.span>
          </AnimatePresence>
        </Button>
      </m.div>
    </m.div>
  );
}

function FanHub({
  shape,
  cell,
  cellFace,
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
  shape: FanShape;
  cell: FanShape;
  cellFace: ReactNode;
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
  const swap = reduced ? CROSSFADE : { duration: 0.14 };
  const settling = !useIsPresent() || closing;
  return (
    <m.div
      className={cn(
        "pointer-events-auto relative z-0 col-start-1 row-start-1 overflow-hidden rounded-card border bg-surface transition-shadow duration-150 starting:shadow-card",
        settling ? "border-line shadow-card" : "border-line-strong shadow-overlay",
      )}
      initial={reduced ? { ...shape, opacity: 0 } : cell}
      animate={reduced ? { ...shape, opacity: closing ? 0 : 1 } : closing ? cell : shape}
      exit={{
        ...(reduced ? { opacity: 0 } : cell),
        pointerEvents: "none",
        transition: reduced ? CROSSFADE : HOME_SPRING,
      }}
      transition={
        reduced ? { default: INSTANT, opacity: CROSSFADE } : closing ? HOME_SPRING : MORPH_SPRING
      }
    >
      {!reduced && (
        <m.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          initial={{ opacity: 1 }}
          animate={{ opacity: closing ? 1 : 0 }}
          exit={{ opacity: 1, transition: { ...swap, delay: 0.1 } }}
          transition={closing ? { ...swap, delay: 0.1 } : swap}
        >
          {cellFace}
        </m.div>
      )}
      <m.div
        className="flex size-full flex-col items-center justify-center gap-1"
        initial={reduced ? false : { opacity: 0, scale: 0.6 }}
        animate={closing && !reduced ? { opacity: 0, scale: 0.6 } : { opacity: 1, scale: 1 }}
        exit={reduced ? undefined : { opacity: 0, scale: 0.6, transition: swap }}
        transition={reduced ? CROSSFADE : closing ? swap : { ...MORPH_SPRING, delay: 0.08 }}
      >
        <p className="px-1 text-xs font-semibold text-ink" aria-hidden="true">
          {dateLabel}
        </p>
        <div className={cn("flex items-center", !compact && "gap-0.5")}>
          {pages > 1 && (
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
          )}
          <Button
            ref={(node) => {
              if (node) closeRef.current = node;
            }}
            variant="outline"
            size="icon"
            className="size-11 rounded-full"
            aria-label={t("Close")}
            onClick={onClose}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
          {pages > 1 && (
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
          )}
        </div>
        {pages > 1 && (
          <p
            className="px-1 text-(length:--font-size-micro) tabular-nums text-ink-3"
            aria-live="polite"
          >
            {t("{from}–{to} of {total}", range)}
          </p>
        )}
      </m.div>
    </m.div>
  );
}

function useViewportSize() {
  return useSyncExternalStore(subscribeToResize, viewportSnapshot).split("x").map(Number);
}

function useFanPaging(dateKey: string, total: number, pageSize: number) {
  const [state, setState] = useState({ dateKey, page: 0, direction: 0 });
  if (state.dateKey !== dateKey) {
    setState({ dateKey, page: 0, direction: dateKey > state.dateKey ? 1 : -1 });
  }
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(state.page, pages - 1);
  function turn(next: number) {
    if (next < 0 || next >= pages) return;
    setState({ dateKey, page: next, direction: Math.sign(next - page) });
  }
  return { page, pages, direction: state.direction, turn };
}

function useFanClose(dateKey: string, onClose: () => void) {
  const reduced = useReducedMotionPreference();
  const [closingKey, setClosingKey] = useState<string | null>(null);
  if (closingKey !== null && closingKey !== dateKey) setClosingKey(null);
  const closing = closingKey === dateKey;

  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onClose, CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  function requestClose() {
    if (reduced) onClose();
    else setClosingKey(dateKey);
  }

  return { closing, requestClose };
}

function useFanDismissal(viewing: boolean, anchor: Element | null, onDismiss: () => void) {
  const dismiss = useEffectEvent(onDismiss);
  useEffect(() => {
    const onClick = ({ target }: MouseEvent) => {
      if (viewing || !(target instanceof Element) || !target.isConnected) return;
      if (anchor?.contains(target) || !target.closest(KEEPS_FAN)) dismiss();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (viewing || event.key !== "Escape" || event.defaultPrevented) return;
      dismiss();
    };
    const onScroll = ({ target }: Event) => {
      if (anchor && target instanceof Node && target.contains(anchor)) dismiss();
    };
    window.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [viewing, anchor]);
}

function useDrawerWidth(open: boolean): number {
  const [drawerWidth, setDrawerWidth] = useState(0);
  useLayoutEffect(() => {
    if (!open) return;
    let frame = 0;
    function measure() {
      const drawer = document.querySelector<HTMLElement>("[data-side-dialog]");
      if (drawer) setDrawerWidth(drawer.offsetWidth);
      else frame = requestAnimationFrame(measure);
    }
    measure();
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [open]);
  return open ? drawerWidth : 0;
}

export function CalendarFanRing({
  dateKey,
  anchor,
  rows,
  dateLabel,
  shortDateLabel,
  timeLabel,
  origin,
  cellFace,
  viewingPostId,
  onClose,
  onCloseViewing,
  onLanded,
  onViewDetails,
}: {
  dateKey: string;
  anchor: Element | null;
  rows: PostRow[];
  dateLabel: string;
  shortDateLabel: string;
  timeLabel: (date: string) => string;
  origin: FanOrigin;
  cellFace: ReactNode;
  viewingPostId: string | null;
  onClose: () => void;
  onCloseViewing?: () => void;
  onLanded: () => void;
  onViewDetails: (postId: string) => void;
}) {
  const { t } = useI18n();
  const [width, height] = useViewportSize();
  const pageSize = fanPageSize({ width, height });
  const { page, pages, direction, turn } = useFanPaging(dateKey, rows.length, pageSize);
  const closeRef = useRef<HTMLButtonElement>(null);
  const { closing, requestClose } = useFanClose(dateKey, onClose);
  const first = page * pageSize;
  const visible = rows.slice(first, first + pageSize);
  const viewing = viewingPostId !== null;
  useFanDismissal(viewing, anchor, requestClose);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, [dateKey]);
  const room = width - useDrawerWidth(viewing);
  const plan = fanPlan(
    origin,
    { width: room >= MIN_ROOM_BESIDE_DRAWER ? room : width, height },
    visible.length,
  );
  const shapeAt = (x: number, y: number, size: { width: number; height: number }) => ({
    x: x - width / 2,
    y: y - height / 2,
    width: size.width,
    height: size.height,
    rotate: 0,
  });
  const cell = shapeAt(origin.x, origin.y, origin);
  const hubSize = { width: HUB_WIDTH, height: pages > 1 ? 104 : 80 };
  const hub = shapeAt(plan.hub.x, plan.hub.y, hubSize);
  return (
    <CenterDialog open modal={false} closeOnOutsidePress={false}>
      <CenterStageContent
        title={t("Posts for {date}", { date: dateLabel })}
        initialFocus={() => closeRef.current}
        finalFocus={() => anchor?.querySelector("button") ?? null}
        className="pointer-events-none h-dvh w-screen overflow-hidden"
        backdropClassName="pointer-events-none bg-transparent backdrop-blur-none"
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") turn(page - 1);
          if (event.key === "ArrowRight") turn(page + 1);
        }}
      >
        <LazyMotion features={domAnimation} strict>
          <AnimatePresence initial>
            {visible.map((row, index) => (
              <FanCard
                key={index}
                row={row}
                time={timeLabel(row.date)}
                target={{
                  ...shapeAt(plan.slots[index].x, plan.slots[index].y, {
                    width: plan.cardWidth,
                    height: plan.cardHeight,
                  }),
                  rotate: plan.slots[index].rotate,
                }}
                tucked={shapeAt(origin.x, origin.y, {
                  width: plan.cardWidth,
                  height: plan.cardHeight,
                })}
                turned={direction !== 0}
                direction={direction}
                delay={index * 0.018}
                closing={closing}
                viewed={row.id === viewingPostId}
                onSelect={() => onViewDetails(row.id)}
              />
            ))}
          </AnimatePresence>
          <AnimatePresence initial onExitComplete={onLanded}>
            <FanHub
              key={dateKey}
              shape={hub}
              cell={cell}
              cellFace={cellFace}
              compact={width < 640}
              closing={closing}
              dateLabel={shortDateLabel}
              page={page}
              pages={pages}
              range={{ from: first + 1, to: first + visible.length, total: rows.length }}
              closeRef={closeRef}
              onTurn={turn}
              onClose={() => {
                if (viewing) onCloseViewing?.();
                requestClose();
              }}
            />
          </AnimatePresence>
        </LazyMotion>
      </CenterStageContent>
    </CenterDialog>
  );
}
