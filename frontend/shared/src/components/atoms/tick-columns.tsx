/*
 * Adapted from TUFFUI "Diverging Bars" (https://github.com/yurigok/tuffui)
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
import { domAnimation, LazyMotion, m } from "motion/react";
import { useReducedMotionPreference } from "../primitives/use-reduced-motion";
import { cn } from "@medias/ui/utils";

const TICKS = 20;
const LABELLED_COLUMNS = 8;

export interface TickColumn {
  key: string;
  label: string;
  value: number;
  total: number;
  text: string;
}

function ticksFor(value: number, peak: number): number {
  return value > 0 ? Math.max(1, Math.round((value / peak) * TICKS)) : 0;
}

export function TickColumns({
  columns,
  active,
  onActiveChange,
  label,
  className,
}: {
  columns: readonly TickColumn[];
  active: number | null;
  onActiveChange: (index: number | null) => void;
  label: string;
  className?: string;
}): React.ReactElement {
  const reduced = useReducedMotionPreference();
  const peak = Math.max(1, ...columns.map((column) => column.total));
  const step = Math.max(1, Math.ceil(columns.length / LABELLED_COLUMNS));
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") return onActiveChange(null);
    const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!move) return;
    event.preventDefault();
    const from = active ?? (move > 0 ? -1 : 0);
    onActiveChange((from + move + columns.length) % columns.length);
  };

  return (
    <LazyMotion features={domAnimation}>
      <div
        tabIndex={0}
        role="group"
        aria-label={label}
        onKeyDown={onKeyDown}
        onBlur={() => onActiveChange(null)}
        onPointerLeave={() => onActiveChange(null)}
        className={cn(
          "flex min-w-0 items-stretch rounded-control outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        {columns.map((column, index) => {
          const filled = ticksFor(column.value, peak);
          const rest = ticksFor(column.total, peak);
          return (
            <div
              key={column.key}
              aria-hidden="true"
              onPointerEnter={() => onActiveChange(index)}
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center gap-1.5 px-px transition-opacity sm:px-1",
                active !== null && active !== index && "opacity-40",
              )}
            >
              {columns.length <= LABELLED_COLUMNS && (
                <span className="font-mono text-(length:--font-size-micro) tabular-nums text-ink-2">
                  {column.text}
                </span>
              )}
              <m.span
                className="flex w-full max-w-14 flex-1 origin-bottom flex-col-reverse gap-0.5"
                initial={reduced ? false : { scaleY: 0.2, opacity: 0 }}
                animate={{ scaleY: 1, opacity: 1 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 280, damping: 16, delay: index * 0.02 }
                }
              >
                {Array.from({ length: TICKS }, (_, tick) => (
                  <span
                    key={tick}
                    className={cn(
                      "min-h-px flex-1 rounded-full transition-colors duration-300 motion-reduce:transition-none",
                      tick < filled ? "bg-accent" : tick < rest ? "bg-accent/30" : "bg-line/50",
                    )}
                  />
                ))}
              </m.span>
              <span className="flex h-4 w-full justify-center whitespace-nowrap text-(length:--font-size-micro) text-ink-3">
                {index % step === 0 ? column.label : ""}
              </span>
            </div>
          );
        })}
      </div>
    </LazyMotion>
  );
}
