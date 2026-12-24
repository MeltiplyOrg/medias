import { useLayoutEffect, useRef, useState } from "react";
import { domAnimation, LazyMotion, m } from "motion/react";
import { useReducedMotionPreference } from "./use-reduced-motion";

const GLIDE = { type: "spring", stiffness: 150, damping: 24, mass: 0.9 } as const;
const INSTANT = { duration: 0 } as const;
const MARGIN = 20;
const OVERVIEW = 0.92;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Frame {
  x: number;
  y: number;
  scale: number;
  spot: Box | null;
}

function boxWithin(node: HTMLElement, root: HTMLElement): Box {
  let x = 0;
  let y = 0;
  let at: Element | null = node;
  while (at instanceof HTMLElement && at !== root) {
    x += at.offsetLeft;
    y += at.offsetTop;
    at = at.offsetParent;
  }
  return { x, y, width: node.offsetWidth, height: node.offsetHeight };
}

function place(view: number, content: number, start: number, end: number): number {
  if (content + MARGIN * 2 <= view) return (view - content) / 2;
  if (end + MARGIN * 2 <= view) return MARGIN;
  if (content - start + MARGIN * 2 <= view) return view - content - MARGIN;
  return Math.min(MARGIN, Math.max(view - content - MARGIN, view / 2 - (start + end) / 2));
}

function frameFor(view: Box, world: Box, spot: Box | null, zoom: number): Frame {
  const overview = Math.min(view.width / world.width, view.height / world.height) * OVERVIEW;
  const fitted = spot
    ? Math.min((view.width - MARGIN * 2) / spot.width, (view.height - MARGIN * 2) / spot.height)
    : overview;
  const scale = spot ? Math.max(overview, Math.min(zoom, fitted)) : overview;
  const shown = spot ?? world;
  return {
    scale,
    spot,
    x: place(view.width, world.width * scale, shown.x * scale, (shown.x + shown.width) * scale),
    y: place(view.height, world.height * scale, shown.y * scale, (shown.y + shown.height) * scale),
  };
}

const SETTLE_MS = 450;

function locate(world: HTMLElement, spot: string): Box | null {
  const selector = `[data-stage-spot="${spot}"]`;
  const own = world.querySelector<HTMLElement>(selector);
  if (own) return boxWithin(own, world);
  for (const frame of world.querySelectorAll("iframe")) {
    const inner = frame.contentDocument?.querySelector(selector);
    if (!inner) continue;
    const rect = inner.getBoundingClientRect();
    const at = boxWithin(frame, world);
    return { x: at.x + rect.x, y: at.y + rect.y, width: rect.width, height: rect.height };
  }
  return null;
}

function watch(world: HTMLElement, view: HTMLElement, measure: () => void): () => void {
  let frame = 0;
  let settle = 0;
  const schedule = () => {
    cancelAnimationFrame(frame);
    clearTimeout(settle);
    frame = requestAnimationFrame(measure);
    settle = window.setTimeout(measure, SETTLE_MS);
  };
  const resizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
  const changes = new MutationObserver(schedule);
  const options = { childList: true, subtree: true, characterData: true };
  const follow = () => {
    for (const inner of world.querySelectorAll("iframe")) {
      const root = inner.contentDocument?.documentElement;
      if (root) changes.observe(root, options);
    }
    schedule();
  };
  resizes?.observe(view);
  resizes?.observe(world);
  changes.observe(world, options);
  world.addEventListener("load", follow, true);
  follow();
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(settle);
    world.removeEventListener("load", follow, true);
    resizes?.disconnect();
    changes.disconnect();
  };
}

function useFrame(spot: string | null, zoom: number) {
  const viewRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  useLayoutEffect(() => {
    const view = viewRef.current;
    const world = worldRef.current;
    if (!view || !world) return;
    const measure = () => {
      if (!view.offsetWidth || !world.offsetWidth) return;
      const next = frameFor(
        boxWithin(view, view),
        { x: 0, y: 0, width: world.offsetWidth, height: world.offsetHeight },
        spot ? locate(world, spot) : null,
        zoom,
      );
      next.x = Math.round(next.x);
      next.y = Math.round(next.y);
      setFrame((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    };
    measure();
    return watch(world, view, measure);
  }, [spot, zoom]);
  return { viewRef, worldRef, frame };
}

export function StageCamera({
  spot,
  zoom = 1.6,
  children,
}: {
  spot: string | null;
  zoom?: number;
  children: React.ReactNode;
}): React.ReactElement {
  const reducedMotion = useReducedMotionPreference();
  const { viewRef, worldRef, frame } = useFrame(spot, zoom);
  const [settled, setSettled] = useState(false);
  const transition = reducedMotion || !settled ? INSTANT : GLIDE;
  const ring = frame?.spot;
  return (
    <div ref={viewRef} className="relative size-full overflow-hidden">
      <LazyMotion features={domAnimation} strict>
        <m.div
          ref={worldRef}
          className="absolute top-0 left-0 w-max origin-top-left"
          initial={false}
          animate={frame ? { x: frame.x, y: frame.y, scale: frame.scale } : {}}
          transition={transition}
          onAnimationComplete={() => setSettled(frame !== null)}
        >
          {children}
          <m.span
            data-stage-ring=""
            className="pointer-events-none absolute top-0 left-0 rounded-control outline-2 outline-accent ring-6 ring-accent/15 outline-solid"
            initial={false}
            animate={
              ring
                ? {
                    x: ring.x - 4,
                    y: ring.y - 4,
                    width: ring.width + 8,
                    height: ring.height + 8,
                    opacity: 1,
                  }
                : { opacity: 0 }
            }
            transition={transition}
          />
        </m.div>
      </LazyMotion>
    </div>
  );
}
