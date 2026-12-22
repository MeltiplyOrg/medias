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
import { cn } from "@medias/ui/utils";

const TICKS = 20;
const LABELLED_COLUMNS = 8;
const SPACED_COLUMNS = 40;
const SPRING =
  "ease-[linear(0,0.035_2.1%,0.141,0.281_6.7%,0.723_12.9%,0.938_16.7%,1.017,1.077,1.121,1.149_24.3%,1.159,1.163_27%,1.154,1.129_32.8%,1.051_39.6%,1.017_43.1%,0.991,0.977_51%,0.974_53.8%,0.975_57.1%,0.997_69.8%,1.003_76.9%,1)]";

export interface TickColumn {
  key: string;
  label: string;
  text: string;
  strands: readonly string[];
  value: number;
  total: number;
}

function share(value: number, peak: number): string {
  const ticks = value > 0 ? Math.max(1, Math.round((value / peak) * TICKS)) : 0;
  return `${(ticks / TICKS) * 100}%`;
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
  const peak = Math.max(1, ...columns.map((column) => column.total));
  const step = Math.max(1, Math.ceil(columns.length / LABELLED_COLUMNS));
  const gap =
    columns.length <= LABELLED_COLUMNS
      ? `${Math.min(20, 45 / Math.max(1, columns.length - 1))}%`
      : columns.length <= SPACED_COLUMNS
        ? "2px"
        : "0px";
  const strands = columns.flatMap((column, group) =>
    column.strands.map((id, index) => ({ id, index, group, column })),
  );
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") return onActiveChange(null);
    const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!move) return;
    event.preventDefault();
    const from = active ?? (move > 0 ? -1 : 0);
    onActiveChange((from + move + columns.length) % columns.length);
  };
  const captions = (text: (column: TickColumn, index: number) => string, tone: string) => (
    <div
      aria-hidden="true"
      className="flex h-4 gap-x-(--gap)"
      style={{ "--gap": gap } as React.CSSProperties}
    >
      {columns.map((column, index) => (
        <span
          key={column.key}
          onPointerEnter={() => onActiveChange(index)}
          className={cn(
            "flex min-w-0 flex-1 justify-center whitespace-nowrap text-(length:--font-size-micro) tabular-nums transition-opacity duration-500 starting:opacity-0 motion-reduce:transition-none",
            tone,
            active !== null && active !== index && "opacity-40",
          )}
        >
          {text(column, index)}
        </span>
      ))}
    </div>
  );

  return (
    <div
      tabIndex={0}
      role="group"
      aria-label={label}
      onKeyDown={onKeyDown}
      onBlur={() => onActiveChange(null)}
      onPointerLeave={() => onActiveChange(null)}
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-control outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {columns.length <= LABELLED_COLUMNS &&
        captions((column) => column.text, "font-mono text-ink-2")}
      <div aria-hidden="true" className="relative flex min-h-0 flex-1 overflow-hidden">
        {strands.map((strand, position) => {
          const { column, group, index } = strand;
          const last = index === column.strands.length - 1;
          const ends = cn(index === 0 && "rounded-s-sm", last && "rounded-e-sm");
          const fill = cn(
            "absolute bottom-0 left-0 h-(--fill) delay-(--delay) transition-[height,right,border-radius] duration-700 starting:h-0 motion-reduce:transition-none",
            SPRING,
            last ? "right-0" : "-right-px",
            ends,
          );
          const delay = `${Math.round((position / strands.length) * 220)}ms`;
          return (
            <span
              key={strand.id}
              onPointerEnter={() => onActiveChange(group)}
              className={cn(
                "relative ms-(--ms) min-w-0 grow-(--grow) basis-0 transition-[flex-grow,margin,opacity] duration-700 ease-[cubic-bezier(0.34,1.3,0.64,1)] motion-reduce:transition-none",
                active !== null && active !== group && "opacity-40",
              )}
              style={
                {
                  "--grow": 1 / column.strands.length,
                  "--ms": index === 0 && group > 0 ? gap : "0px",
                } as React.CSSProperties
              }
            >
              <span
                className={cn(
                  "absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--line)_55%,var(--card))]",
                  last ? "right-0" : "-right-px",
                  ends,
                )}
              />
              <span
                className={cn(fill, "bg-[color-mix(in_srgb,var(--accent)_30%,var(--card))]")}
                style={
                  { "--fill": share(column.total, peak), "--delay": delay } as React.CSSProperties
                }
              />
              <span
                className={cn(fill, "bg-accent")}
                style={
                  { "--fill": share(column.value, peak), "--delay": delay } as React.CSSProperties
                }
              />
            </span>
          );
        })}
        <span className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(to_bottom,var(--card)_0_2px,transparent_2px_5%)]" />
      </div>
      {captions((column, index) => (index % step === 0 ? column.label : ""), "text-ink-3")}
    </div>
  );
}
