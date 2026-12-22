import {
  forwardRef,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentType,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { animate, domAnimation, LazyMotion, m } from "motion/react";
import { Button } from "@medias/ui/button";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { cn } from "@medias/ui/utils";

const WIDTH_SPRING = { type: "spring", stiffness: 380, damping: 24 } as const;
const HEIGHT_SPRING = { type: "spring", stiffness: 300, damping: 22 } as const;
const LABEL_SPRING = { type: "spring", stiffness: 300, damping: 26 } as const;
const HIGHLIGHT_SPRING = { type: "spring", stiffness: 340, damping: 28 } as const;
const POP_SPRING = { type: "spring", stiffness: 520, damping: 14, velocity: 6 } as const;
const INSTANT = { duration: 0 } as const;
const REVEAL = { duration: 0.22, delay: 0.04, ease: "easeOut" } as const;

export function DynamicIsland({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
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
          "fixed inset-x-0 bottom-4 z-(--z-selection-bar) mx-auto mb-(--safe-area-bottom) w-max",
          className,
        )}
      >
        <m.div
          className="flex justify-center overflow-hidden rounded-full bg-ink text-ink-inverse shadow-overlay"
          initial={false}
          animate={size ?? undefined}
          transition={reducedMotion ? INSTANT : { width: WIDTH_SPRING, height: HEIGHT_SPRING }}
        >
          <div ref={contentRef} className="w-max max-w-[calc(100vw-16px)] shrink-0 self-start">
            {children}
          </div>
        </m.div>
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
          : { opacity: 0, scale: 0.9, filter: "blur(6px)" }
      }
      transition={reducedMotion || !active ? INSTANT : REVEAL}
    >
      {children}
    </m.div>
  );
}

export interface DynamicIslandItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ComponentType<{ className?: string }>;
  label: string;
  current?: boolean;
}

export const DynamicIslandItem = forwardRef<HTMLButtonElement, DynamicIslandItemProps>(
  ({ icon: Icon, label, current = false, className, onClick, ...props }, ref) => {
    const reducedMotion = useReducedMotionPreference();
    const iconRef = useRef<HTMLSpanElement>(null);

    return (
      <Button
        {...props}
        ref={ref}
        variant="ghost"
        className={cn(
          "h-7 min-w-8 gap-0 rounded-full px-2 text-ink-inverse/55 hover:bg-ink-inverse/8 hover:text-ink-inverse active:bg-ink-inverse/14",
          current && "text-ink-inverse hover:bg-transparent",
          className,
        )}
        aria-label={label}
        title={current ? undefined : label}
        aria-current={current ? "page" : undefined}
        onClick={(event) => {
          if (!reducedMotion && iconRef.current) {
            animate(iconRef.current, { scale: [0.72, 1] }, POP_SPRING);
          }
          onClick?.(event);
        }}
      >
        <span ref={iconRef} className="flex">
          <Icon className="size-4" />
        </span>
        <m.span
          className="block overflow-hidden text-xs font-medium"
          aria-hidden="true"
          initial={false}
          animate={{
            width: current ? "auto" : 0,
            paddingLeft: current ? 6 : 0,
            opacity: current ? 1 : 0,
          }}
          transition={reducedMotion ? INSTANT : LABEL_SPRING}
        >
          {label}
        </m.span>
      </Button>
    );
  },
);
DynamicIslandItem.displayName = "DynamicIslandItem";

export function DynamicIslandHighlight({ activeKey }: { activeKey: string | null }) {
  const reducedMotion = useReducedMotionPreference();
  const ref = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ x: number; width: number; travel: boolean } | null>(null);

  useLayoutEffect(() => {
    const row = ref.current?.parentElement;
    const item = row?.querySelector<HTMLElement>("[aria-current='page']");
    if (!row || !item || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const next = item.getBoundingClientRect();
      if (!next.width) return;
      const x = next.left - row.getBoundingClientRect().left;
      setBox((previous) => ({ x, width: next.width, travel: previous !== null }));
    });
    for (const element of row.querySelectorAll("button")) observer.observe(element);
    observer.observe(row);
    return () => observer.disconnect();
  }, [activeKey]);

  return (
    <span ref={ref} className="contents" aria-hidden="true">
      {activeKey && box && (
        <m.span
          className="pointer-events-none absolute inset-y-1.5 left-0 rounded-full bg-ink-inverse/14"
          initial={{ x: box.x, width: box.width }}
          animate={{ x: box.x, width: box.width }}
          transition={reducedMotion || !box.travel ? INSTANT : HIGHLIGHT_SPRING}
        />
      )}
    </span>
  );
}
