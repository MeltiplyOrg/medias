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
import { ScrubGroup } from "../primitives/scrub-group";

const TICKS = 20;
const LABELLED_COLUMNS = 8;
export interface TickColumn {
  key: string;
  label: string;
  text: string;
  strands: readonly string[];
  value: number;
  total: number;
}

interface StrandStyle extends React.CSSProperties {
  "--grow": number;
}

interface FillStyle extends React.CSSProperties {
  "--fill": string;
  "--delay": string;
}

function share(value: number, peak: number): string {
  const ticks = value > 0 ? Math.max(1, Math.round((value / peak) * TICKS)) : 0;
  return `${(ticks / TICKS) * 100}%`;
}

function Captions({
  columns,
  texts,
  tone,
  active,
  onActiveChange,
}: {
  columns: readonly TickColumn[];
  texts: readonly string[];
  tone: string;
  active: number | null;
  onActiveChange: (index: number | null) => void;
}) {
  return (
    <div aria-hidden="true" className="flex h-4">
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
          {texts[index]}
        </span>
      ))}
    </div>
  );
}

function Strand({
  column,
  peak,
  delay,
  dimmed,
  onEnter,
}: {
  column: TickColumn;
  peak: number;
  delay: number;
  dimmed: boolean;
  onEnter: () => void;
}) {
  const fill = cn(
    "absolute bottom-0 left-0 -right-px h-(--fill) delay-(--delay) transition-[height] duration-700 ease-(--ease-spring) starting:h-0 motion-reduce:transition-none",
  );
  const grow: StrandStyle = { "--grow": 1 / column.strands.length };
  const total: FillStyle = { "--fill": share(column.total, peak), "--delay": `${delay}ms` };
  const value: FillStyle = { "--fill": share(column.value, peak), "--delay": `${delay}ms` };
  return (
    <span
      onPointerEnter={onEnter}
      className={cn(
        "relative min-w-0 grow-(--grow) basis-0 transition-[flex-grow,opacity] duration-700 ease-(--ease-spring) motion-reduce:transition-none",
        dimmed && "opacity-40",
      )}
      style={grow}
    >
      <span className="absolute inset-y-0 -right-px left-0 bg-[color-mix(in_srgb,var(--line)_55%,var(--card))]" />
      <span
        className={cn(fill, "bg-[color-mix(in_srgb,var(--accent)_30%,var(--card))]")}
        style={total}
      />
      <span className={cn(fill, "bg-accent")} style={value} />
    </span>
  );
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
  const strands = columns.flatMap((column, group) =>
    column.strands.map((id) => ({ id, group, column })),
  );
  const stepTo = (key: string) => {
    const move = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
    if (!move) return false;
    const from = active ?? (move > 0 ? -1 : 0);
    onActiveChange((from + move + columns.length) % columns.length);
    return true;
  };
  return (
    <ScrubGroup
      label={label}
      onArrow={stepTo}
      onReset={() => onActiveChange(null)}
      className={cn("gap-1.5", className)}
    >
      {columns.length <= LABELLED_COLUMNS && (
        <Captions
          columns={columns}
          texts={columns.map((column) => column.text)}
          tone="font-mono text-ink-2"
          active={active}
          onActiveChange={onActiveChange}
        />
      )}
      <div aria-hidden="true" className="relative flex min-h-0 flex-1 overflow-hidden">
        {strands.map((strand, position) => (
          <Strand
            key={strand.id}
            column={strand.column}
            peak={peak}
            delay={Math.round((position / strands.length) * 220)}
            dimmed={active !== null && active !== strand.group}
            onEnter={() => onActiveChange(strand.group)}
          />
        ))}
        <span className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(to_bottom,var(--card)_0_2px,transparent_2px_5%)]" />
      </div>
      <Captions
        columns={columns}
        texts={columns.map((column, index) => (index % step === 0 ? column.label : ""))}
        tone="text-ink-3"
        active={active}
        onActiveChange={onActiveChange}
      />
    </ScrubGroup>
  );
}
