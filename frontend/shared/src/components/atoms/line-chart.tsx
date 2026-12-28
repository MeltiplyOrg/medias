import { memo, useMemo } from "react";
import { domAnimation, LazyMotion, m } from "motion/react";
import { cn } from "@medias/ui/utils";
import { morphPath } from "../primitives/morph-path";
import { ScrubGroup } from "../primitives/scrub-group";
import { useReducedMotionPreference } from "../primitives/use-reduced-motion";

const LABELS = 6;
const VERTICES = 384;
const HEADROOM = 14;
const FOOTROOM = 4;
const SPRING = { type: "spring", stiffness: 260, damping: 28 } as const;
const INSTANT = { duration: 0 } as const;
const DASHES = "5 4";
const MUTED = 0.18;
const CONTEXT = 0.35;
const STROKE = {
  accent: "stroke-accent",
  deep: "stroke-series-deep",
  soft: "stroke-series-soft",
  context: "stroke-ink-3",
  red: "stroke-red",
} as const;
const FILL = {
  accent: "fill-accent",
  deep: "fill-series-deep",
  soft: "fill-series-soft",
  context: "fill-ink-3",
  red: "fill-red",
} as const;
const RULE = {
  accent: "border-accent",
  deep: "border-series-deep",
  soft: "border-series-soft",
  context: "border-ink-3",
  red: "border-red",
} as const;
const DOT = {
  accent: "bg-accent",
  deep: "bg-series-deep",
  soft: "bg-series-soft",
  context: "bg-ink-3",
  red: "bg-red",
} as const;

export interface LinePoint {
  key: string;
  label: string;
}

export interface LineSeries {
  id: string;
  values: readonly number[];
  tone?: keyof typeof STROKE;
  dashed?: boolean;
  hidden?: boolean;
}

interface Position {
  x: number;
  y: number;
}

interface Trace extends Omit<LineSeries, "values" | "tone"> {
  tone: keyof typeof STROKE;
  positions: readonly Position[];
}

interface MarkStyle extends React.CSSProperties {
  left: string;
  top?: string;
}

function scale(series: readonly LineSeries[], logarithmic: boolean) {
  const values = series.filter((item) => !item.hidden).flatMap((item) => item.values);
  const shape = (value: number) =>
    logarithmic ? Math.sign(value) * Math.log1p(Math.abs(value)) : value;
  const floor = Math.min(0, ...values);
  const peak = Math.max(0, ...values);
  const span = shape(peak) - shape(floor) || 1;
  const y = (value: number) =>
    HEADROOM + (1 - (shape(value) - shape(floor)) / span) * (100 - HEADROOM - FOOTROOM);
  return { y, peak };
}

function opacityOf(trace: Trace, focus: string | undefined): number {
  if (trace.hidden) return 0;
  if (focus && focus !== trace.id) return MUTED;
  return trace.tone === "context" ? CONTEXT : 1;
}

function areaPath(positions: readonly Position[], baseline: number): string {
  const first = positions[0];
  const last = positions[positions.length - 1];
  if (!first || !last) return "";
  const line = morphPath(positions, VERTICES);
  return `${line} L ${last.x.toFixed(2)} ${baseline} L ${first.x} ${baseline} Z`;
}

const Plot = memo(function Plot({
  traces,
  focus,
  baseline,
  ceiling,
}: {
  traces: readonly Trace[];
  focus: string | undefined;
  baseline: number;
  ceiling: number;
}) {
  const reducedMotion = useReducedMotionPreference();
  const transition = reducedMotion ? INSTANT : SPRING;
  const drawn = traces.filter((trace) => !trace.hidden && trace.tone !== "context");
  const lead = drawn[0];
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="absolute inset-0 size-full overflow-visible transition-[clip-path] duration-700 ease-out [clip-path:inset(-8px_-8px_-8px_-8px)] starting:[clip-path:inset(-8px_100%_-8px_-8px)] motion-reduce:transition-none"
    >
      {[ceiling, baseline].map((level, index) => (
        <line
          key={index}
          x1="0"
          x2="100"
          y1={level}
          y2={level}
          vectorEffect="non-scaling-stroke"
          className="stroke-line-soft"
        />
      ))}
      <LazyMotion features={domAnimation} strict>
        {lead && (
          <m.path
            className={FILL[lead.tone]}
            initial={false}
            animate={{
              d: areaPath(lead.positions, baseline),
              opacity: drawn.length === 1 ? 0.1 : 0,
            }}
            transition={transition}
          />
        )}
        {traces.map((trace) => (
          <m.path
            key={trace.id}
            fill="none"
            strokeWidth={trace.tone === "context" ? 1.5 : 2}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={trace.dashed ? DASHES : undefined}
            vectorEffect="non-scaling-stroke"
            className={STROKE[trace.tone]}
            initial={false}
            animate={{
              d: morphPath(trace.positions, VERTICES),
              opacity: opacityOf(trace, focus),
            }}
            transition={transition}
          />
        ))}
      </LazyMotion>
    </svg>
  );
});

function layout(series: readonly LineSeries[], count: number, logarithmic: boolean) {
  const { y, peak } = scale(series, logarithmic);
  const traces: Trace[] = series.map(({ values, tone = "accent", ...item }) => ({
    ...item,
    tone,
    positions: values.map((value, index) => ({ x: slotCentre(index, count), y: y(value) })),
  }));
  return { traces, peak, baseline: y(0), ceiling: y(peak) };
}

const Targets = memo(function Targets({
  points,
  onActiveChange,
  onSelect,
}: {
  points: readonly LinePoint[];
  onActiveChange: (index: number | null) => void;
  onSelect?: (index: number) => void;
}) {
  return (
    <div className="absolute inset-0 flex">
      {points.map((point, index) => (
        <span
          key={point.key}
          data-point={index}
          className={cn("min-w-0 flex-1", onSelect && "cursor-pointer")}
          onPointerEnter={() => onActiveChange(index)}
          onPointerDown={() => onActiveChange(index)}
          onClick={onSelect && (() => onSelect(index))}
        />
      ))}
    </div>
  );
});

function Marks({
  traces,
  focus,
  index,
}: {
  traces: readonly Trace[];
  focus: string | undefined;
  index: number;
}) {
  return traces.map((trace) => {
    const marked = trace.positions[index];
    if (!marked || trace.tone === "context") return null;
    const place: MarkStyle = { left: `${marked.x}%`, top: `${marked.y}%` };
    return (
      <span
        key={trace.id}
        className={cn(
          "pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card transition-[left,top,opacity,scale] duration-300 ease-(--ease-spring) motion-reduce:transition-none",
          DOT[trace.tone],
          trace.hidden && "scale-0 opacity-0",
          !trace.hidden && focus && focus !== trace.id && "opacity-20",
        )}
        style={place}
      />
    );
  });
}

export function SeriesSwatch({
  tone = "accent",
  dashed,
  on,
}: Pick<LineSeries, "tone" | "dashed"> & { on: boolean }): React.ReactElement {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block w-3.5 origin-left border-t-2 transition duration-500 ease-(--ease-spring) motion-reduce:transition-none",
        RULE[tone],
        dashed && "border-dashed",
        !on && "scale-x-0 opacity-0",
      )}
    />
  );
}

function slotCentre(index: number, count: number): number {
  return ((index + 0.5) / count) * 100;
}

function DateAxis({ points, active }: { points: readonly LinePoint[]; active: number | null }) {
  const step = Math.max(1, Math.ceil(points.length / LABELS));
  return (
    <div aria-hidden="true" className="relative h-4">
      {points.map((point, index) => {
        if (index % step !== 0 && active !== index) return null;
        const place: MarkStyle = { left: `${slotCentre(index, points.length)}%` };
        return (
          <span
            key={point.key}
            className={cn(
              "absolute top-0 -translate-x-1/2 whitespace-nowrap text-(length:--font-size-micro) text-ink-3 transition-all duration-500 ease-(--ease-spring) starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none",
              active === index && "text-ink",
            )}
            style={place}
          >
            {point.label}
          </span>
        );
      })}
    </div>
  );
}

export function LineChart({
  points,
  series,
  active,
  onActiveChange,
  onSelect,
  label,
  format,
  logarithmic = false,
  ceilingNote,
  focus,
  className,
}: {
  points: readonly LinePoint[];
  series: readonly LineSeries[];
  active: number | null;
  onActiveChange: (index: number | null) => void;
  onSelect?: (index: number) => void;
  label: string;
  format?: (value: number) => string;
  logarithmic?: boolean;
  ceilingNote?: string;
  focus?: string;
  className?: string;
}): React.ReactElement {
  const { traces, peak, baseline, ceiling } = useMemo(
    () => layout(series, points.length, logarithmic),
    [series, points.length, logarithmic],
  );
  const note: MarkStyle = { left: "0%", top: `${ceiling}%` };
  const stepTo = (key: string) => {
    if (key === "Enter" && onSelect && active !== null) {
      onSelect(active);
      return true;
    }
    const move = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
    if (!move) return false;
    const from = active ?? (move > 0 ? -1 : 0);
    onActiveChange((from + move + points.length) % points.length);
    return true;
  };
  const rule: MarkStyle | undefined =
    active === null ? undefined : { left: `${slotCentre(active, points.length)}%` };
  return (
    <ScrubGroup
      label={label}
      onArrow={stepTo}
      onReset={() => onActiveChange(null)}
      className={cn("gap-1.5", className)}
    >
      <div aria-hidden="true" className="relative min-h-0 flex-1">
        {rule && <span className="absolute inset-y-0 w-px bg-line" style={rule} />}
        <Plot traces={traces} focus={focus} baseline={baseline} ceiling={ceiling} />
        <span
          className="absolute -translate-y-full pb-0.5 font-mono text-(length:--font-size-micro) tabular-nums text-ink-3 transition-all duration-500 ease-(--ease-spring) motion-reduce:transition-none"
          style={note}
        >
          {[format?.(peak), ceilingNote].filter(Boolean).join(" · ")}
        </span>
        <Marks traces={traces} focus={focus} index={active ?? points.length - 1} />
        <Targets points={points} onActiveChange={onActiveChange} onSelect={onSelect} />
      </div>
      <DateAxis points={points} active={active} />
    </ScrubGroup>
  );
}
