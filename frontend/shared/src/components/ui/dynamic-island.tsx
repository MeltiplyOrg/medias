import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { animate, domAnimation, LazyMotion, m } from "motion/react";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { cn } from "@medias/ui/utils";

const WIDTH_SPRING = { type: "spring", stiffness: 380, damping: 32 } as const;
const HEIGHT_SPRING = { type: "spring", stiffness: 300, damping: 28 } as const;
const MAGNET_SPRING = { type: "spring", stiffness: 420, damping: 17 } as const;
const REVEAL_SPRING = { type: "spring", stiffness: 420, damping: 32 } as const;
const ENTER_SPRING = { type: "spring", stiffness: 360, damping: 28 } as const;
const INSTANT = { duration: 0 } as const;
const FADE = { duration: 0.18, ease: "easeOut" } as const;

const PULL_RANGE = 280;
const PULL_X = 64;
const PULL_Y = 44;
const GROWTH = 0.55;

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

export function DynamicIsland({
  children,
  className,
  contained = true,
}: {
  children: ReactNode;
  className?: string;
  contained?: boolean;
}) {
  const reducedMotion = useReducedMotionPreference();
  const contentRef = useRef<HTMLDivElement>(null);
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

  return (
    <LazyMotion features={domAnimation} strict>
      <div
        className={cn(
          "pointer-events-none fixed inset-x-0 bottom-4 z-(--z-selection-bar) mx-auto mb-(--safe-area-bottom) w-max",
          className,
        )}
      >
        <m.div
          className={cn(
            "pointer-events-auto flex justify-center rounded-full bg-island text-island-ink shadow-raised",
            contained && "overflow-hidden",
          )}
          initial={reducedMotion ? false : { opacity: 0, y: 16, scale: 0.85 }}
          animate={{ opacity: 1, y: 0, scale: 1, ...size }}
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
      </div>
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
    let pull = { x: 0, y: 0 };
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
    };
    const release = () => {
      if (!closeness && !pressed) return;
      pull = { x: 0, y: 0 };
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
