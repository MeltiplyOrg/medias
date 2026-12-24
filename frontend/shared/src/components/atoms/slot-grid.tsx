/*
 * Adapted from TUFFUI "Delivery Heatmap" (https://github.com/yurigok/tuffui)
 * Adapted from TUFFUI "Tick Gauge" (https://github.com/yurigok/tuffui)
 *
 * MIT License
 * Copyright (c) 2026 TUFFUI contributors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
 * NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

 */
import { useId } from "react";
import { domMax, LazyMotion, m } from "motion/react";
import { useReducedMotionPreference } from "../primitives/use-reduced-motion";
import { cn } from "@medias/ui/utils";
import { ScrubGroup } from "../primitives/scrub-group";

const LEVELS = ["20%", "40%", "60%", "80%", "100%"] as const;
const MARK_SPRING = { type: "spring", stiffness: 420, damping: 32 } as const;
const INSTANT = { duration: 0 } as const;
const DOTS = 5;
const SHADES = [
  "bg-accent/40",
  "bg-accent/55",
  "bg-accent/70",
  "bg-accent/85",
  "bg-accent",
] as const;

function levelOf(value: number): number {
  return Math.min(LEVELS.length - 1, Math.floor(value * LEVELS.length));
}

export interface Slot {
  row: number;
  column: number;
}

const ARROW_STEPS = new Map([
  ["ArrowRight", { row: 0, column: 1 }],
  ["ArrowLeft", { row: 0, column: -1 }],
  ["ArrowDown", { row: 1, column: 0 }],
  ["ArrowUp", { row: -1, column: 0 }],
]);

function SlotTotals({
  totals,
  activeColumn,
}: {
  totals: readonly number[];
  activeColumn: number | undefined;
}) {
  const peak = Math.max(...totals, Number.EPSILON);
  return (
    <div aria-hidden="true" className="flex gap-0.5 pb-1">
      <span className="w-8 shrink-0" />
      {totals.map((total, column) => {
        const dots = Math.round((total / peak) * DOTS);
        return (
          <span key={column} className="flex min-w-0 flex-1 flex-col-reverse items-center gap-0.5">
            {Array.from({ length: DOTS }, (_, dot) => (
              <span
                key={dot}
                className={cn(
                  "size-1 rounded-full transition-colors duration-500 motion-reduce:transition-none",
                  dot >= dots
                    ? "bg-line"
                    : activeColumn === column
                      ? "bg-ink"
                      : SHADES[levelOf(total / peak)],
                )}
              />
            ))}
          </span>
        );
      })}
    </div>
  );
}

function SlotRow({
  row,
  label,
  columns,
  intensity,
  weak,
  current,
  activeRow,
  onActiveChange,
  markId,
}: {
  markId: string;
  row: number;
  label: string;
  columns: number;
  intensity: (slot: Slot) => number | null;
  weak: ((slot: Slot) => boolean) | undefined;
  current: Slot | null | undefined;
  activeRow: number | undefined;
  onActiveChange: (slot: Slot | null) => void;
}) {
  const reduced = useReducedMotionPreference();
  return (
    <div aria-hidden="true" className="flex min-h-4 flex-1 items-stretch gap-0.5">
      <span
        className={cn(
          "flex w-8 shrink-0 items-center truncate text-(length:--font-size-micro)",
          activeRow === row ? "text-ink" : "text-ink-3",
        )}
      >
        {label}
      </span>
      {Array.from({ length: columns }, (_, column) => {
        const value = intensity({ row, column });
        const marked = current?.row === row && current.column === column;
        return (
          <span
            key={column}
            onPointerEnter={() => onActiveChange({ row, column })}
            className="relative min-w-0 flex-1 rounded-xs bg-line/50"
          >
            {marked && (
              <m.span
                layoutId={markId}
                className="pointer-events-none absolute inset-0 z-10 rounded-xs ring-2 ring-ink"
                transition={reduced ? INSTANT : MARK_SPRING}
              />
            )}
            {value !== null && (
              <m.span
                className={cn(
                  "absolute inset-x-0 bottom-0 origin-bottom rounded-xs transition-colors duration-500",
                  SHADES[levelOf(value)],
                  weak?.({ row, column }) && "opacity-35",
                )}
                initial={{ scaleY: reduced ? 1 : 0, height: LEVELS[levelOf(value)] }}
                animate={{ scaleY: 1, height: LEVELS[levelOf(value)] }}
                transition={
                  reduced
                    ? INSTANT
                    : { type: "spring", stiffness: 320, damping: 18, delay: column * 0.015 }
                }
              />
            )}
          </span>
        );
      })}
    </div>
  );
}

function SlotAxis({ labels, every }: { labels: readonly string[]; every: number }) {
  return (
    <div aria-hidden="true" className="flex gap-0.5">
      <span className="w-8 shrink-0" />
      {labels.map((label, column) => (
        <span
          key={column}
          className="flex min-w-0 flex-1 justify-center font-mono text-(length:--font-size-micro) text-ink-3"
        >
          {column % every === 0 ? label : ""}
        </span>
      ))}
    </div>
  );
}

export function SlotGrid({
  rowLabels,
  columnLabels,
  axisEvery,
  intensity,
  weak,
  highlight,
  active,
  onActiveChange,
  label,
  className,
}: {
  rowLabels: readonly string[];
  columnLabels: readonly string[];
  axisEvery: number;
  intensity: (slot: Slot) => number | null;
  weak?: (slot: Slot) => boolean;
  highlight?: Slot;
  active: Slot | null;
  onActiveChange: (slot: Slot | null) => void;
  label: string;
  className?: string;
}): React.ReactElement {
  const rows = rowLabels.length;
  const markId = useId();
  const totals = columnLabels.map((_, column) =>
    rowLabels.reduce((sum, __, row) => sum + (intensity({ row, column }) ?? 0), 0),
  );
  const stepTo = (key: string) => {
    const step = ARROW_STEPS.get(key);
    if (!step) return false;
    const from = active ?? highlight ?? { row: 0, column: 0 };
    onActiveChange({
      row: (from.row + step.row + rows) % rows,
      column: (from.column + step.column + columnLabels.length) % columnLabels.length,
    });
    return true;
  };

  return (
    <LazyMotion features={domMax}>
      <ScrubGroup
        label={label}
        onArrow={stepTo}
        onReset={() => onActiveChange(null)}
        className={cn("gap-1", className)}
      >
        <SlotTotals totals={totals} activeColumn={active?.column} />
        {rowLabels.map((rowLabel, row) => (
          <SlotRow
            key={row}
            row={row}
            label={rowLabel}
            columns={columnLabels.length}
            intensity={intensity}
            weak={weak}
            markId={markId}
            current={active ?? highlight}
            activeRow={active?.row}
            onActiveChange={onActiveChange}
          />
        ))}
        <SlotAxis labels={columnLabels} every={axisEvery} />
      </ScrubGroup>
    </LazyMotion>
  );
}
