import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { animate, AnimatePresence, domAnimation, LazyMotion, m } from "motion/react";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { cn } from "@medias/ui/utils";
import { useContentSize } from "../primitives/use-content-size";

const WIDTH_SPRING = { type: "spring", stiffness: 380, damping: 32 } as const;
const HEIGHT_SPRING = { type: "spring", stiffness: 300, damping: 28 } as const;
const MAGNET_SPRING = {
  type: "spring",
  stiffness: 420,
  damping: 17,
  restDelta: 0.5,
  restSpeed: 10,
} as const;
const MAGNET_SCALE_SPRING = { ...MAGNET_SPRING, restDelta: 0.003, restSpeed: 0.06 } as const;
const REVEAL_SPRING = { type: "spring", stiffness: 420, damping: 32 } as const;
const ENTER_SPRING = { type: "spring", stiffness: 360, damping: 28 } as const;
const INSTANT = { duration: 0 } as const;
const FADE = { duration: 0.18, ease: "easeOut" } as const;
const LEAVE = { duration: 0.14, ease: "easeOut" } as const;
const SHOWN = { opacity: 1, scale: 1, filter: "blur(0px)" } as const;
const GONE = { opacity: 0, scale: 0.85, filter: "blur(6px)" } as const;
const GHOST_FRAMES = [
  { opacity: 1, transform: "scale(1)", filter: "blur(0px)" },
  { opacity: 0, transform: "scale(0.85)", filter: "blur(6px)" },
];
const GHOST_TIMING = { duration: 180, easing: "ease-out", fill: "forwards" } as const;

const LEAN_SPRING = { type: "spring", stiffness: 300, damping: 16 } as const;
const PULL_RANGE = 280;
const LEAN_X = 6;
const LEAN_Y = 3;
const PULL_X = 64;
const PULL_Y = 44;
const GROWTH = 0.2;
const BEHIND_DIALOG = "[data-dialog-surface], [data-dialog-backdrop], [data-stage-dialog]";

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

function keepOnScreen(x: number, size: { width: number } | null) {
  return size ? Math.max(x, (size.width - window.innerWidth) / 2 + SIDE_GAP) : x;
}

function shellPosition(
  shift: { x: number; y: number; pin?: boolean },
  modal: boolean,
  size: { width: number; height: number } | null,
) {
  if (modal) return { pinned: false, position: { x: 0, y: CENTER_LIFT } };
  const pinned = Boolean(shift.pin && size && size.height > TALL);
  return { pinned, position: { x: keepOnScreen(shift.x, size), y: pinned ? 0 : shift.y } };
}

const SHELL_TRANSITION = {
  default: ENTER_SPRING,
  opacity: FADE,
  width: WIDTH_SPRING,
  height: HEIGHT_SPRING,
};

function useShellSize() {
  const { contentRef, size } = useContentSize();
  const [settled, setSettled] = useState(size);
  return { contentRef, size, resizing: size !== settled, settle: () => setSettled(size) };
}

function useRaisedLayer(elevated: boolean, modal: boolean) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [dimming, setDimming] = useState(modal);
  if (modal && !dimming) setDimming(true);
  const raised = elevated || dimming;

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

  return layerRef;
}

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
  const { contentRef, size, resizing, settle } = useShellSize();
  const layerRef = useRaisedLayer(elevated, modal);
  const { pinned, position } = shellPosition(shift, modal, size);

  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        ref={layerRef}
        className={cn(
          "pointer-events-none fixed inset-x-0 top-16 bottom-0 flex h-auto flex-col justify-end overflow-visible border-0 bg-transparent p-0 z-(--z-selection-bar) mx-auto mb-(--safe-control-bottom) w-max sm:mb-[max(1rem,var(--safe-area-bottom))]",
          className,
        )}
        inert={inert}
        initial={false}
        animate={position}
        transition={reducedMotion ? INSTANT : SHIFT_SPRING}
      >
        <m.div
          data-island=""
          className={cn(
            "pointer-events-auto relative flex shrink-0 self-center justify-center bg-island text-island-ink transition-shadow duration-300 motion-reduce:transition-none",
            modal ? "shadow-scrim" : "shadow-scrim-clear",
            (contained || resizing) && "overflow-hidden",
          )}
          onAnimationComplete={settle}
          initial={reducedMotion ? false : { opacity: 0, y: 16, scale: 0.85 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
            borderRadius: size ? Math.min(size.height / 2, CORNER) : CORNER,
            ...size,
          }}
          transition={reducedMotion ? INSTANT : SHELL_TRANSITION}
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

function pressLeaningControl(event: MouseEvent) {
  const { currentTarget, target } = event;
  if (!(currentTarget instanceof Element) || !(target instanceof Element)) return;
  if (target.closest("button, a")) return;
  const control = currentTarget.querySelector<HTMLElement>("button, a");
  control?.focus({ preventScroll: true });
  control?.click();
}

function useRestingPress() {
  const restingRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const resting = restingRef.current;
    resting?.addEventListener("click", pressLeaningControl);
    return () => resting?.removeEventListener("click", pressLeaningControl);
  }, []);

  return restingRef;
}

export function DynamicIslandMagnet({ children }: { children: ReactNode }) {
  const reducedMotion = useReducedMotionPreference();
  const anchorRef = useRestingPress();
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
        { ...MAGNET_SPRING, scaleX: MAGNET_SCALE_SPRING, scaleY: MAGNET_SCALE_SPRING },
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
      if (event.target instanceof Element && event.target.closest(BEHIND_DIALOG)) return release();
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
  }, [anchorRef, reducedMotion]);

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

function afterPaint(run: () => void): () => void {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(run);
  });
  return () => cancelAnimationFrame(frame);
}

function useAfterPaint<Value>(value: Value, before: Value = value): Value {
  const [painted, setPainted] = useState(before);
  useEffect(() => afterPaint(() => setPainted(() => value)), [value]);
  return painted;
}

function leaveGhost(node: HTMLElement) {
  const host = node.closest<HTMLElement>("[data-island]");
  if (!host || !("animate" in node)) return;
  const ghost = document.createElement("div");
  ghost.append(node.cloneNode(true));
  ghost.className = "pointer-events-none absolute inset-0 m-auto h-fit w-max";
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  queueMicrotask(() => {
    if (node.isConnected) return;
    host.append(ghost);
    afterPaint(() => {
      ghost.animate(GHOST_FRAMES, GHOST_TIMING).onfinish = () => ghost.remove();
    });
  });
}

export function DynamicIslandContent({
  children,
  arrives = true,
}: {
  children: ReactNode;
  arrives?: boolean;
}) {
  const reducedMotion = useReducedMotionPreference();
  const nodeRef = useRef<HTMLDivElement>(null);
  const arrived = useAfterPaint(true, false) || reducedMotion || !arrives;

  useLayoutEffect(() => {
    const node = nodeRef.current;
    if (!node || reducedMotion) return;
    return () => leaveGhost(node);
  }, [reducedMotion]);

  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        ref={nodeRef}
        initial={reducedMotion || !arrives ? false : GONE}
        animate={arrived ? SHOWN : GONE}
        transition={
          reducedMotion ? INSTANT : { default: REVEAL_SPRING, opacity: FADE, filter: FADE }
        }
      >
        {children}
      </m.div>
    </LazyMotion>
  );
}

function layerMotion(active: boolean, painted: boolean) {
  if (active !== painted) return { animate: active ? GONE : SHOWN, transition: INSTANT };
  if (!active) return { animate: GONE, transition: LEAVE };
  return { animate: SHOWN, transition: { default: REVEAL_SPRING, opacity: FADE, filter: FADE } };
}

export function DynamicIslandLayer({
  active,
  children,
  className,
}: Pick<HTMLAttributes<HTMLDivElement>, "children" | "className"> & { active: boolean }) {
  const reducedMotion = useReducedMotionPreference();
  const painted = useAfterPaint(active);
  const shown = reducedMotion ? active : painted;
  const motion = layerMotion(active, shown);
  const [left, setLeft] = useState(!active);
  if (active && left) setLeft(false);
  return (
    <m.div
      className={cn(
        className,
        !active && "pointer-events-none absolute inset-0 m-auto h-fit w-max",
      )}
      inert={!active}
      aria-hidden={active ? undefined : true}
      initial={false}
      hidden={left}
      animate={motion.animate}
      transition={reducedMotion ? INSTANT : motion.transition}
      onAnimationComplete={() => setLeft(!active && !shown)}
    >
      {children}
    </m.div>
  );
}
