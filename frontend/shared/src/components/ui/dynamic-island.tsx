import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";
import { Trash2, type LucideIcon } from "lucide-react";
import { animate, AnimatePresence, domAnimation, LazyMotion, m } from "motion/react";
import { Button } from "./button";
import { useDialogOpenerFocus } from "./dialog-opener-focus";
import { renderOpenDiv } from "../primitives/state-render";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { cn } from "@medias/ui/utils";

const WIDTH_SPRING = { type: "spring", stiffness: 380, damping: 32 } as const;
const HEIGHT_SPRING = { type: "spring", stiffness: 300, damping: 28 } as const;
const MAGNET_SPRING = { type: "spring", stiffness: 420, damping: 17 } as const;
const REVEAL_SPRING = { type: "spring", stiffness: 420, damping: 32 } as const;
const ENTER_SPRING = { type: "spring", stiffness: 360, damping: 28 } as const;
const INSTANT = { duration: 0 } as const;
const FADE = { duration: 0.18, ease: "easeOut" } as const;

const LEAN_SPRING = { type: "spring", stiffness: 300, damping: 16 } as const;
const PULL_RANGE = 280;
const LEAN_X = 6;
const LEAN_Y = 3;
const PULL_X = 64;
const PULL_Y = 44;
const GROWTH = 0.2;

const SHIFT_SPRING = { type: "spring", stiffness: 300, damping: 26 } as const;
const REST = { x: 0, y: 0 };
const CORNER = 24;
const SLIDE_SPRING = { type: "spring", stiffness: 380, damping: 34 } as const;
const SLIDE_VARIANTS = {
  enter: (direction: number) => ({ x: `${direction * 100}%`, opacity: 0 }),
  center: { x: "0%", opacity: 1 },
  exit: (direction: number) => ({ x: `${direction * -100}%`, opacity: 0 }),
};
const SIDE_GAP = 8;
const CENTER_LIFT = -24;
const SCRIM_FADE_MS = 300;
const TALL = 80;

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

export function DynamicIsland({
  children,
  className,
  contained = true,
  shift = REST,
  inert = false,
  elevated = false,
  modal = false,
}: {
  children: ReactNode;
  className?: string;
  contained?: boolean;
  shift?: { x: number; y: number; pin?: boolean };
  inert?: boolean;
  elevated?: boolean;
  modal?: boolean;
}) {
  const reducedMotion = useReducedMotionPreference();
  const contentRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setSize({ width: content.offsetWidth, height: content.offsetHeight }),
    );
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  const pinned = !modal && Boolean(shift.pin && size && size.height > TALL);
  const [dimming, setDimming] = useState(modal);
  if (modal && !dimming) setDimming(true);
  const raised = elevated || dimming;
  const rest = pinned ? 0 : shift.y;
  const x = size ? Math.max(shift.x, (size.width - window.innerWidth) / 2 + SIDE_GAP) : shift.x;

  useEffect(() => {
    if (modal) return;
    const timer = setTimeout(() => setDimming(false), SCRIM_FADE_MS);
    return () => clearTimeout(timer);
  }, [modal]);

  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!raised || !layer?.showPopover) return;
    layer.popover = "manual";
    layer.showPopover();
    return () => {
      const focused = document.activeElement;
      layer.hidePopover();
      layer.removeAttribute("popover");
      if (focused instanceof HTMLElement && layer.contains(focused)) focused.focus();
    };
  }, [raised]);

  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        ref={layerRef}
        className={cn(
          "pointer-events-none fixed inset-x-0 top-16 bottom-4 flex h-auto flex-col justify-end overflow-visible border-0 bg-transparent p-0 z-(--z-selection-bar) mx-auto mb-(--safe-area-bottom) w-max",
          className,
        )}
        inert={inert}
        initial={false}
        animate={{ x: modal ? 0 : x, y: modal ? CENTER_LIFT : rest }}
        transition={reducedMotion ? INSTANT : SHIFT_SPRING}
      >
        <m.div
          data-island=""
          className={cn(
            "pointer-events-auto flex shrink-0 self-center justify-center bg-island text-island-ink transition-shadow duration-300 motion-reduce:transition-none",
            modal ? "shadow-scrim" : "shadow-scrim-clear",
            contained && "overflow-hidden",
          )}
          initial={reducedMotion ? false : { opacity: 0, y: 16, scale: 0.85 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
            borderRadius: size ? Math.min(size.height / 2, CORNER) : CORNER,
            ...size,
          }}
          transition={
            reducedMotion
              ? INSTANT
              : {
                  default: ENTER_SPRING,
                  opacity: FADE,
                  width: WIDTH_SPRING,
                  height: HEIGHT_SPRING,
                }
          }
        >
          <div ref={contentRef} className="w-max max-w-[calc(100vw-16px)] shrink-0 self-start">
            {children}
          </div>
        </m.div>
        <m.div
          aria-hidden="true"
          className="basis-0"
          initial={false}
          animate={{ flexGrow: modal ? 0.5 : Number(pinned) }}
          transition={reducedMotion ? INSTANT : SHIFT_SPRING}
        />
      </m.div>
    </LazyMotion>
  );
}

export function DynamicIslandMagnet({ children }: { children: ReactNode }) {
  const reducedMotion = useReducedMotionPreference();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const bodyRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const anchor = anchorRef.current;
    const body = bodyRef.current;
    if (!anchor || !body || reducedMotion) return;
    const label = body.querySelector<HTMLElement>("[data-magnet-label]");
    let pull = { x: 0, y: 0 };
    let lean = { x: 0, y: 0 };
    let closeness = 0;
    let pressed = false;
    const settle = () => {
      const grown = 1 + GROWTH * closeness;
      body.dataset.energy = closeness.toFixed(3);
      animate(
        body,
        { ...pull, scaleX: pressed ? grown * 0.98 : grown, scaleY: pressed ? grown * 0.9 : grown },
        MAGNET_SPRING,
      );
      if (label) animate(label, lean, LEAN_SPRING);
    };
    const release = () => {
      if (!closeness && !pressed) return;
      pull = { x: 0, y: 0 };
      lean = { x: 0, y: 0 };
      closeness = 0;
      pressed = false;
      settle();
    };
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const box = anchor.getBoundingClientRect();
      if (!box.width) return;
      const x = event.clientX - (box.left + box.width / 2);
      const y = event.clientY - (box.top + box.height / 2);
      const gap = Math.hypot(
        Math.max(Math.abs(x) - box.width / 2, 0),
        Math.max(Math.abs(y) - box.height / 2, 0),
      );
      if (gap >= PULL_RANGE) {
        release();
        return;
      }
      closeness = 1 - gap / PULL_RANGE;
      const strength = Math.sqrt(closeness);
      pull = { x: clamp(x * 0.5, PULL_X) * strength, y: clamp(y * 0.6, PULL_Y) * strength };
      lean = { x: clamp(x * 0.15, LEAN_X) * strength, y: clamp(y * 0.2, LEAN_Y) * strength };
      settle();
    };
    const press = () => {
      pressed = true;
      settle();
    };
    const lift = () => {
      if (!pressed) return;
      pressed = false;
      settle();
    };
    window.addEventListener("pointermove", follow, { passive: true });
    window.addEventListener("pointerup", lift);
    anchor.addEventListener("pointerdown", press);
    document.documentElement.addEventListener("pointerleave", release);
    return () => {
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerup", lift);
      anchor.removeEventListener("pointerdown", press);
      document.documentElement.removeEventListener("pointerleave", release);
    };
  }, [reducedMotion]);

  return (
    <span ref={anchorRef} className="flex">
      <span ref={bodyRef} className="flex">
        {children}
      </span>
    </span>
  );
}

export function DynamicIslandSwap({
  id,
  direction,
  children,
  className,
}: {
  id: string;
  direction: 1 | -1;
  children: ReactNode;
  className?: string;
}) {
  const reducedMotion = useReducedMotionPreference();
  return (
    <LazyMotion features={domAnimation} strict>
      <div className={cn("relative overflow-hidden", className)}>
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <m.div
            key={id}
            className="size-full"
            custom={direction}
            variants={SLIDE_VARIANTS}
            initial="enter"
            animate="center"
            exit="exit"
            transition={reducedMotion ? INSTANT : { default: SLIDE_SPRING, opacity: FADE }}
          >
            {children}
          </m.div>
        </AnimatePresence>
      </div>
    </LazyMotion>
  );
}

export function DynamicIslandLayer({
  active,
  children,
  className,
}: Pick<HTMLAttributes<HTMLDivElement>, "children" | "className"> & { active: boolean }) {
  const reducedMotion = useReducedMotionPreference();
  return (
    <m.div
      className={className}
      hidden={!active}
      initial={false}
      animate={
        active
          ? { opacity: 1, scale: 1, filter: "blur(0px)" }
          : { opacity: 0, scale: 0.9, filter: "blur(4px)" }
      }
      transition={
        reducedMotion || !active ? INSTANT : { default: REVEAL_SPRING, opacity: FADE, filter: FADE }
      }
    >
      {children}
    </m.div>
  );
}

export interface DynamicIslandConfirmProps {
  open: boolean;
  title: ReactNode;
  description: ReactNode;
  cancelLabel: ReactNode;
  confirmLabel: ReactNode;
  icon?: LucideIcon;
  extraAction?: { label: ReactNode; onSelect: () => void };
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DynamicIslandConfirm({
  open,
  title,
  description,
  cancelLabel,
  confirmLabel,
  icon: Icon = Trash2,
  extraAction,
  busy = false,
  onCancel,
  onConfirm,
}: DynamicIslandConfirmProps) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const findCancel = useCallback(
    () => contentRef.current?.querySelector<HTMLElement>("[data-alert-dialog-cancel]") ?? null,
    [],
  );
  const { captureOpener, initialFocus, finalFocus } = useDialogOpenerFocus({
    defaultInitialFocus: findCancel,
    contentRef,
  });
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      captureOpener(node);
      contentRef.current = node;
    },
    [captureOpener],
  );
  const cancel = () => {
    if (!busy) onCancel();
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => !next && cancel()}
      container={typeof document === "undefined" ? undefined : document.body}
    >
      <AlertDialogBackdrop
        render={renderOpenDiv}
        className="fixed inset-0 z-30 m-0 size-full"
        onPointerUp={(event) => event.button === 0 && cancel()}
      />
      <AlertDialogContent
        inline
        ref={attach}
        initialFocus={initialFocus}
        finalFocus={finalFocus}
        render={renderOpenDiv}
        data-lenis-prevent=""
        className="flex w-96 max-w-full flex-col gap-4 p-5 outline-none"
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <span
            aria-hidden="true"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground transition duration-300 ease-out starting:scale-50 starting:opacity-0 motion-reduce:transition-none"
          >
            <Icon className="size-6" />
          </span>
          <AlertDialogTitle className="text-base font-semibold text-island-ink">
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm leading-snug text-island-ink/65">
            {description}
          </AlertDialogDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <AlertDialogClose
            data-alert-dialog-cancel=""
            disabled={busy}
            render={
              <Button
                variant="ghost"
                size="default"
                className="flex-1 rounded-full bg-island-ink/14 text-island-ink hover:bg-island-ink/22 hover:text-island-ink focus-visible:ring-offset-island"
              />
            }
          >
            {cancelLabel}
          </AlertDialogClose>
          {extraAction && (
            <Button
              variant="ghost"
              size="default"
              disabled={busy}
              className="flex-1 rounded-full bg-island-ink text-island hover:bg-island-ink hover:text-island focus-visible:ring-offset-island"
              onClick={extraAction.onSelect}
            >
              {extraAction.label}
            </Button>
          )}
          <Button
            variant="destructive"
            size="default"
            disabled={busy}
            className="flex-1 rounded-full focus-visible:ring-offset-island"
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
