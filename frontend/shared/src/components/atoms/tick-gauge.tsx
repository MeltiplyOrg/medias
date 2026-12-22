/*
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

const SWEEP = 220;
const CENTER_X = 120;
const CENTER_Y = 112;
const OUTER = 96;
const INNER = 76;
const TICKS = 44;

function polar(degrees: number, radius: number): readonly [number, number] {
  const angle = ((degrees - 90) * Math.PI) / 180;
  return [CENTER_X + radius * Math.cos(angle), CENTER_Y + radius * Math.sin(angle)];
}

export function TickGauge({
  value,
  label,
  valueText,
  minLabel,
  maxLabel,
  children,
  className,
}: {
  value: number;
  label: string;
  valueText: string;
  minLabel: string;
  maxLabel: string;
  children: React.ReactNode;
  className?: string;
}): React.ReactElement {
  const reduced = useReducedMotionPreference();
  const share = Math.min(Math.max(value, 0), 1);
  const [minX, minY] = polar(-SWEEP / 2, OUTER);
  const [maxX, maxY] = polar(SWEEP / 2, OUTER);
  return (
    <LazyMotion features={domAnimation}>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={share}
        aria-valuetext={valueText}
        className={cn("relative mx-auto w-full max-w-56", className)}
      >
        <svg viewBox="0 0 240 176" aria-hidden="true" className="block w-full overflow-visible">
          {Array.from({ length: TICKS }, (_, index) => {
            const position = index / (TICKS - 1);
            const [x1, y1] = polar(-SWEEP / 2 + SWEEP * position, INNER);
            const [x2, y2] = polar(-SWEEP / 2 + SWEEP * position, OUTER);
            const filled = share > 0 && position <= share;
            return (
              <g key={index}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  className="stroke-line"
                />
                {filled && (
                  <m.line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    className="stroke-accent"
                    initial={reduced ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: reduced ? 0 : index * 0.014 }}
                  />
                )}
              </g>
            );
          })}
          <text x={minX} y={minY + 20} textAnchor="middle" className="fill-ink-3 text-xs">
            {minLabel}
          </text>
          <text x={maxX} y={maxY + 20} textAnchor="middle" className="fill-ink-3 text-xs">
            {maxLabel}
          </text>
        </svg>
        <div className="absolute inset-x-0 top-3/5 flex -translate-y-1/2 flex-col items-center text-center">
          {children}
        </div>
      </div>
    </LazyMotion>
  );
}

const BAR_TICKS = 20;

export type TickShade = "strong" | "medium" | "soft";

const SHADES: Record<TickShade, string> = {
  strong: "bg-accent",
  medium: "bg-accent/60",
  soft: "bg-accent/30",
};

export interface TickSegment {
  value: number;
  shade: TickShade;
}

export function TickBar({
  value = 0,
  segments,
  ticks = BAR_TICKS,
  className,
}: {
  value?: number;
  segments?: readonly TickSegment[];
  ticks?: number;
  className?: string;
}): React.ReactElement {
  const ends: { end: number; shade: TickShade }[] = [];
  for (const segment of segments ?? [{ value, shade: "strong" as const }]) {
    const size =
      segment.value > 0 ? Math.max(1, Math.round(Math.min(segment.value, 1) * ticks)) : 0;
    ends.push({ end: (ends.at(-1)?.end ?? 0) + size, shade: segment.shade });
  }
  return (
    <span aria-hidden="true" className={cn("flex h-3 w-full items-stretch gap-px", className)}>
      {Array.from({ length: ticks }, (_, index) => {
        const segment = ends.find((end) => index < end.end);
        return (
          <span
            key={index}
            className={cn(
              "flex-1 rounded-full transition-colors duration-500 motion-reduce:transition-none",
              segment ? SHADES[segment.shade] : "bg-line",
            )}
          />
        );
      })}
    </span>
  );
}
