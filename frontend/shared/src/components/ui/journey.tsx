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
  subject?: string;
  label: string;
  steps: readonly JourneyStep[];
  current: number;
  tone: JourneyTone;
  progress: number | "busy";
  live?: boolean;
  unfinished?: boolean;
  onSelect?: (index: number) => void;
}

const FILL: Record<JourneyTone, string> = {
  accent: "bg-accent",
  green: "bg-green",
  red: "bg-red",
  orange: "bg-orange",
  neutral: "bg-ink-3",
};
const ICON: Partial<Record<JourneyTone, LucideIcon>> = { red: X, orange: TriangleAlert };
const POUR = { type: "spring", stiffness: 260, damping: 32 } as const;
const POP = { type: "spring", stiffness: 500, damping: 18 } as const;
const INSTANT = { duration: 0 } as const;
const BREATHE = { duration: 1.4, ease: "easeInOut", repeat: Infinity } as const;
const STAGGER = 0.07;
const SETTLE = 0.12;

function Track({
  count,
  current,
  reached,
  busy,
}: {
  count: number;
  current: number;
  reached: number;
  busy: boolean;
}) {
  const reducedMotion = useReducedMotionPreference();
  const step = 100 / count;
  const start = `${step / 2}%`;
  const filled = `${Math.min(count - 1, Math.max(0, reached)) * step}%`;
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-3 h-0.5 w-full -translate-y-1/2"
    >
      <rect className="fill-line" x={start} width={`${100 - step}%`} height="100%" />
      <m.rect
        data-journey-fill=""
        className="fill-accent"
        x={start}
        height="100%"
        initial={{ width: "0%" }}
        animate={{ width: filled }}
        transition={reducedMotion ? INSTANT : { ...POUR, delay: SETTLE }}
      />
      {busy && current < count - 1 && (
        <m.rect
          data-journey-busy=""
          className="fill-accent"
          x={`${(current + 0.5) * step}%`}
          width={`${step}%`}
          height="100%"
          initial={false}
          animate={{ opacity: reducedMotion ? 0.4 : [0.15, 0.6, 0.15] }}
          transition={reducedMotion ? INSTANT : BREATHE}
        />
      )}
    </svg>
  );
}

function Knot({
  state,
  tone,
  order,
  live,
  unfinished,
  shown,
}: {
  state: "done" | "current" | "upcoming";
  tone: JourneyTone;
  order: number;
  live: boolean;
  unfinished: boolean;
  shown: boolean;
}) {
  const reducedMotion = useReducedMotionPreference();
  const Icon =
    state === "current" ? (ICON[tone] ?? (live || unfinished ? undefined : Check)) : Check;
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
          "relative flex items-center justify-center rounded-full text-surface transition-[width,height,background-color,border-color] duration-300 motion-reduce:transition-none",
          state === "upcoming" && "size-3 border-2 border-line-strong bg-surface",
          state === "done" && "size-4 bg-accent",
          state === "current" && cn("size-6", FILL[tone]),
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

function StepTab({
  step,
  index,
  current,
  tone,
  live,
  unfinished,
  shown,
}: {
  step: JourneyStep;
  index: number;
  current: number;
  tone: JourneyTone;
  live: boolean;
  unfinished: boolean;
  shown: boolean;
}) {
  const state = index < current ? "done" : index === current ? "current" : "upcoming";
  return (
    <TabsTab
      value={step.id}
      aria-current={state === "current" ? "step" : undefined}
      className="group/step relative flex min-w-0 flex-col items-center gap-1.5 rounded-control pb-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Knot
        state={state}
        tone={tone}
        order={index * 2}
        live={live}
        unfinished={unfinished}
        shown={shown}
      />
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
  subject = "",
  label,
  steps,
  current,
  tone,
  progress,
  live = false,
  unfinished = false,
  onSelect,
}: JourneyProps): React.ReactElement {
  const [picked, setPicked] = React.useState<{ of: string; id: string } | null>(null);
  const shownFor = `${subject}:${current}`;
  const value = picked?.of === shownFor ? picked.id : steps[current]?.id;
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
          if (next === null) return;
          if (!onSelect) return setPicked({ of: shownFor, id: String(next) });
          const index = steps.findIndex((step) => step.id === next);
          if (index < current) onSelect(index);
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
          <Track
            count={steps.length}
            current={current}
            reached={reached}
            busy={progress === "busy"}
          />
          {steps.map((step, index) => (
            <StepTab
              key={step.id}
              step={step}
              index={index}
              current={current}
              tone={tone}
              live={live}
              unfinished={unfinished}
              shown={shown}
            />
          ))}
        </TabsList>
        <MorphHeight>
          {steps
            .filter((step) => step.detail !== null)
            .map((step) => (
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
