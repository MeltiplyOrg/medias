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

export interface LinePoint {
  key: string;
  label: string;
  value: number;
  total?: number;
}

interface Position {
  x: number;
  y: number;
}

interface MarkStyle extends React.CSSProperties {
  left: string;
  top?: string;
}

function scale(points: readonly LinePoint[]) {
  const values = points.flatMap((point) => [point.value, point.total ?? point.value]);
  const floor = Math.min(0, ...values);
  const peak = Math.max(0, ...values);
  const span = peak - floor || 1;
  const y = (value: number) =>
    HEADROOM + (1 - (value - floor) / span) * (100 - HEADROOM - FOOTROOM);
  return { y, peak };
}

function Plot({
  positions,
  context,
  baseline,
  ceiling,
}: {
  positions: readonly Position[];
  context: readonly Position[] | null;
  baseline: number;
  ceiling: number;
}) {
  const reducedMotion = useReducedMotionPreference();
  const transition = reducedMotion ? INSTANT : SPRING;
  const line = morphPath(positions, VERTICES);
  const first = positions[0];
  const last = positions[positions.length - 1];
  const area =
    first && last ? `${line} L ${last.x.toFixed(2)} ${baseline} L ${first.x} ${baseline} Z` : "";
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
        {context && (
          <m.path
            fill="none"
            strokeWidth={1.5}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            className="stroke-ink-3 opacity-35"
            initial={{ d: line }}
            animate={{ d: morphPath(context, VERTICES) }}
            transition={transition}
          />
        )}
        <m.path
          className="fill-accent opacity-10"
          initial={false}
          animate={{ d: area }}
          transition={transition}
        />
        <m.path
          fill="none"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          className="stroke-accent"
          initial={false}
          animate={{ d: line }}
          transition={transition}
        />
      </LazyMotion>
    </svg>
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
  active,
  onActiveChange,
  label,
  format,
  className,
}: {
  points: readonly LinePoint[];
  active: number | null;
  onActiveChange: (index: number | null) => void;
  label: string;
  format: (value: number) => string;
  className?: string;
}): React.ReactElement {
  const { y, peak } = scale(points);
  const ceiling: MarkStyle = { left: "0%", top: `${y(peak)}%` };
  const x = (index: number) => slotCentre(index, points.length);
  const positions = points.map((point, index) => ({ x: x(index), y: y(point.value) }));
  const context = points.some((point) => point.total !== undefined)
    ? points.map((point, index) => ({ x: x(index), y: y(point.total ?? point.value) }))
    : null;
  const marked = positions[active ?? positions.length - 1];
  const stepTo = (key: string) => {
    const move = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
    if (!move) return false;
    const from = active ?? (move > 0 ? -1 : 0);
    onActiveChange((from + move + points.length) % points.length);
    return true;
  };
  const dot: MarkStyle | undefined = marked && { left: `${marked.x}%`, top: `${marked.y}%` };
  const rule: MarkStyle | undefined = marked && { left: `${marked.x}%` };
  return (
    <ScrubGroup
      label={label}
      onArrow={stepTo}
      onReset={() => onActiveChange(null)}
      className={cn("gap-1.5", className)}
    >
      <div aria-hidden="true" className="relative min-h-0 flex-1">
        {active !== null && <span className="absolute inset-y-0 w-px bg-line" style={rule} />}
        <Plot positions={positions} context={context} baseline={y(0)} ceiling={y(peak)} />
        <span
          className="absolute -translate-y-full pb-0.5 font-mono text-(length:--font-size-micro) tabular-nums text-ink-3 transition-all duration-500 ease-(--ease-spring) motion-reduce:transition-none"
          style={ceiling}
        >
          {format(peak)}
        </span>
        <span
          className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-card transition-[left,top] duration-300 ease-(--ease-spring) motion-reduce:transition-none"
          style={dot}
        />
        <div className="absolute inset-0 flex">
          {points.map((point, index) => (
            <span
              key={point.key}
              className="min-w-0 flex-1"
              onPointerEnter={() => onActiveChange(index)}
              onPointerDown={() => onActiveChange(index)}
            />
          ))}
        </div>
      </div>
      <DateAxis points={points} active={active} />
    </ScrubGroup>
  );
}
