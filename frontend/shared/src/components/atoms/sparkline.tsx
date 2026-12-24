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
import { morphPath } from "../primitives/morph-path";
import { useReducedMotionPreference } from "../primitives/use-reduced-motion";
import { cn } from "@medias/ui/utils";

const WIDTH = 72;
const HEIGHT = 28;
const VERTICES = 96;
const SPRING = { type: "spring", stiffness: 260, damping: 28 } as const;
const DRAW = { duration: 0.7, ease: "easeOut" } as const;
const INSTANT = { duration: 0 } as const;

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
  const points = values.map((value, index) => ({
    x: (index / (values.length - 1)) * (WIDTH - 6) + 3,
    y: HEIGHT - 3 - ((value - min) / span) * (HEIGHT - 6),
  }));
  const line = morphPath(points, VERTICES);
  const first = points[0] ?? { x: 0, y: 0 };
  const last = points[points.length - 1] ?? first;
  const area = `${line} L ${last.x} ${HEIGHT} L ${first.x} ${HEIGHT} Z`;
  const end = { cx: last.x, cy: last.y };
  const morph = reduced ? INSTANT : SPRING;
  return (
    <LazyMotion features={domAnimation}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        aria-hidden="true"
        className={cn("h-7 w-18 shrink-0 overflow-visible", className)}
      >
        <m.path
          className="fill-accent opacity-10"
          initial={{ d: area }}
          animate={{ d: area }}
          transition={morph}
        />
        <m.path
          fill="none"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-accent"
          initial={{ d: line, pathLength: reduced ? 1 : 0 }}
          animate={{ d: line, pathLength: 1 }}
          transition={{ d: morph, pathLength: reduced ? INSTANT : DRAW }}
        />
        <m.circle r={2.5} className="fill-accent" initial={end} animate={end} transition={morph} />
      </svg>
    </LazyMotion>
  );
}
