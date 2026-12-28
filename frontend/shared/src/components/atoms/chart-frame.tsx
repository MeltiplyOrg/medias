import { memo } from "react";
import { cn } from "@medias/ui/utils";
import { ScrubGroup } from "../primitives/scrub-group";

const LABELS = 6;

export const DOT = {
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

export interface MarkStyle extends React.CSSProperties {
  left: string;
  top?: string;
}

export function slotCentre(index: number, count: number): number {
  return ((index + 0.5) / count) * 100;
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

export interface ChartFrameProps {
  points: readonly LinePoint[];
  active: number | null;
  onActiveChange: (index: number | null) => void;
  onSelect?: (index: number) => void;
  label: string;
  className?: string;
  children: React.ReactNode;
}

export function ChartFrame({
  points,
  active,
  onActiveChange,
  onSelect,
  label,
  className,
  children,
}: ChartFrameProps): React.ReactElement {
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
  return (
    <ScrubGroup
      label={label}
      onArrow={stepTo}
      onReset={() => onActiveChange(null)}
      className={cn("gap-1.5", className)}
    >
      <div aria-hidden="true" className="relative min-h-0 flex-1">
        {children}
        <Targets points={points} onActiveChange={onActiveChange} onSelect={onSelect} />
      </div>
      <DateAxis points={points} active={active} />
    </ScrubGroup>
  );
}
