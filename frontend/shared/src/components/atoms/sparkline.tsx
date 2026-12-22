/*
 * Adapted from TUFFUI "Stat Grid" (https://github.com/yurigok/tuffui)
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

const WIDTH = 72;
const HEIGHT = 28;

export function Sparkline({
  values,
  className,
}: {
  values: readonly number[];
  className?: string;
}): React.ReactElement | null {
  const reduced = useReducedMotionPreference();
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values.map((value, index): [number, number] => [
    (index / (values.length - 1)) * (WIDTH - 6) + 3,
    HEIGHT - 3 - ((value - min) / span) * (HEIGHT - 6),
  ]);
  const line = points
    .map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join("");
  const [firstX] = points[0] ?? [0, 0];
  const [lastX, lastY] = points[points.length - 1] ?? [0, 0];
  return (
    <LazyMotion features={domAnimation}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        aria-hidden="true"
        className={cn("h-7 w-18 shrink-0 overflow-visible", className)}
      >
        <path
          d={`${line}L${lastX},${HEIGHT}L${firstX},${HEIGHT}Z`}
          className="fill-accent opacity-10"
        />
        <m.path
          d={line}
          fill="none"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-accent"
          initial={reduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.7, ease: "easeOut" }}
        />
        <circle cx={lastX} cy={lastY} r={2.5} className="fill-accent" />
      </svg>
    </LazyMotion>
  );
}
