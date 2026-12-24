import * as React from "react";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Check, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { domAnimation, LazyMotion, m } from "motion/react";
import { cn } from "@medias/ui/utils";
import { SlidingHighlight } from "../primitives/sliding-highlight";
import { useReducedMotionPreference } from "../primitives/use-reduced-motion";
import { MorphHeight } from "./morph-height";

export type JourneyTone = "accent" | "green" | "red" | "orange" | "neutral";

export interface JourneyStep {
  id: string;
  label: string;
  detail: React.ReactNode;
}

export interface JourneyProps {
  label: string;
  steps: readonly JourneyStep[];
  current: number;
  tone: JourneyTone;
  progress: number | "busy";
  live?: boolean;
}

const FILL: Record<JourneyTone, string> = {
  accent: "bg-accent",
  green: "bg-green",
  red: "bg-red",
  orange: "bg-orange",
  neutral: "bg-ink-3",
};
const ICON: Partial<Record<JourneyTone, LucideIcon>> = { red: X, orange: TriangleAlert };
const PATH_FILL = "bg-accent";
const POUR = { type: "spring", stiffness: 260, damping: 32 } as const;
const POP = { type: "spring", stiffness: 500, damping: 18 } as const;
const INSTANT = { duration: 0 } as const;
const BREATHE = { duration: 1.4, ease: "easeInOut", repeat: Infinity } as const;
const STAGGER = 0.07;
const SETTLE = 0.12;

function Half({
  side,
  order,
  filled,
  busy,
}: {
  side: string;
  order: number;
  filled: number;
  busy: boolean;
}) {
  const reducedMotion = useReducedMotionPreference();
  return (
    <span
      aria-hidden="true"
      className={cn("absolute top-3 h-0.5 -translate-y-1/2 overflow-hidden bg-line", side)}
    >
      <m.span
        className={cn("absolute inset-0 origin-left", PATH_FILL)}
        animate={{ scaleX: filled }}
        transition={reducedMotion ? INSTANT : { ...POUR, delay: SETTLE + order * STAGGER }}
      />
      {busy && (
        <m.span
          data-journey-busy=""
          className={cn("absolute inset-0", PATH_FILL)}
          initial={false}
          animate={{ opacity: reducedMotion ? 0.4 : [0.15, 0.6, 0.15] }}
          transition={reducedMotion ? INSTANT : { ...BREATHE, delay: order * STAGGER }}
        />
      )}
    </span>
  );
}

function Knot({
  state,
  tone,
  order,
  live,
  shown,
}: {
  state: "done" | "current" | "upcoming";
  tone: JourneyTone;
  order: number;
  live: boolean;
  shown: boolean;
}) {
  const reducedMotion = useReducedMotionPreference();
  const Icon = state === "current" ? (ICON[tone] ?? (live ? undefined : Check)) : Check;
  return (
    <span className="relative z-10 flex size-6 items-center justify-center" aria-hidden="true">
      {state === "current" && live && (
        <span
          className={cn(
            "absolute inset-0 rounded-full opacity-30 motion-safe:animate-ping",
            FILL[tone],
          )}
        />
      )}
      <m.span
        className={cn(
          "relative flex items-center justify-center rounded-full text-surface",
          state === "upcoming" && "size-3 border-2 border-line-strong bg-surface",
          state === "done" && "size-4 bg-accent",
          state === "current" && cn("size-6 ring-4 ring-surface", FILL[tone]),
        )}
        animate={{ scale: shown ? 1 : 0.4 }}
        transition={reducedMotion ? INSTANT : { ...POP, delay: SETTLE + order * STAGGER }}
      >
        {state !== "upcoming" &&
          (Icon ? (
            <Icon className={state === "done" ? "size-2.5" : "size-3.5"} strokeWidth={3} />
          ) : (
            <span className="size-2 rounded-full bg-surface" />
          ))}
      </m.span>
    </span>
  );
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function StepTab({
  step,
  index,
  count,
  current,
  reached,
  tone,
  busy,
  live,
  shown,
}: {
  step: JourneyStep;
  index: number;
  count: number;
  current: number;
  reached: number;
  tone: JourneyTone;
  busy: boolean;
  live: boolean;
  shown: boolean;
}) {
  const state = index < current ? "done" : index === current ? "current" : "upcoming";
  return (
    <TabsTab
      value={step.id}
      aria-current={state === "current" ? "step" : undefined}
      className="group/step relative flex min-w-0 flex-col items-center gap-1.5 rounded-control pb-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {index > 0 && (
        <Half
          side="left-0 right-1/2"
          order={index * 2 - 1}
          filled={clamp((reached - index + 0.5) * 2)}
          busy={busy && index === current + 1}
        />
      )}
      {index < count - 1 && (
        <Half
          side="left-1/2 right-0"
          order={index * 2}
          filled={clamp((reached - index) * 2)}
          busy={busy && index === current}
        />
      )}
      <Knot state={state} tone={tone} order={index * 2} live={live} shown={shown} />
      <span
        data-journey-label=""
        className={cn(
          "relative z-10 max-w-full rounded-control px-1.5 py-0.5 text-center text-(length:--font-size-micro) leading-tight transition-colors group-hover/step:text-ink",
          state === "current" ? "font-semibold text-ink" : "text-ink-3",
        )}
      >
        {step.label}
      </span>
    </TabsTab>
  );
}

export function Journey({
  label,
  steps,
  current,
  tone,
  progress,
  live = false,
}: JourneyProps): React.ReactElement {
  const [picked, setPicked] = React.useState<{ current: number; id: string } | null>(null);
  const value = picked?.current === current ? picked.id : steps[current]?.id;
  const listRef = React.useRef<HTMLDivElement>(null);
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const reached = shown ? current + (progress === "busy" ? 0 : progress) : -1;
  return (
    <LazyMotion features={domAnimation} strict>
      <Tabs
        value={value ?? null}
        onValueChange={(next) => {
          if (next !== null) setPicked({ current, id: String(next) });
        }}
      >
        <TabsList
          ref={listRef}
          aria-label={label}
          className="relative grid auto-cols-fr grid-flow-col"
        >
          <SlidingHighlight
            containerRef={listRef}
            itemSelector="[data-journey-label]"
            activeSelector='[aria-selected="true"] [data-journey-label]'
            className="border-transparent bg-hover shadow-none"
          />
          {steps.map((step, index) => (
            <StepTab
              key={step.id}
              step={step}
              index={index}
              count={steps.length}
              current={current}
              reached={reached}
              tone={tone}
              busy={progress === "busy"}
              live={live}
              shown={shown}
            />
          ))}
        </TabsList>
        <MorphHeight>
          {steps.map((step) => (
            <TabsPanel
              key={step.id}
              value={step.id}
              className="pt-2 text-center text-xs text-ink-2 outline-none transition duration-200 data-ending-style:hidden motion-safe:starting:translate-y-1 starting:opacity-0"
            >
              {step.detail}
            </TabsPanel>
          ))}
        </MorphHeight>
      </Tabs>
    </LazyMotion>
  );
}
