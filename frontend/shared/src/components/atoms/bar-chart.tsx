import { cn } from "@medias/ui/utils";
import { ChartFrame, DOT, type ChartFrameProps } from "./chart-frame";

export interface BarSeries {
  id: string;
  values: readonly number[];
  tone?: keyof typeof DOT;
}

interface ColumnStyle extends React.CSSProperties {
  "--column": string;
}

interface SegmentStyle extends React.CSSProperties {
  "--share": number;
}

export function BarChart({
  series,
  ...frame
}: Omit<ChartFrameProps, "children"> & {
  series: readonly BarSeries[];
}): React.ReactElement {
  const { points, active } = frame;
  const totals = points.map((_, index) =>
    series.reduce((sum, item) => sum + (item.values[index] ?? 0), 0),
  );
  const peak = Math.max(1, ...totals);
  return (
    <ChartFrame {...frame}>
      <div className="absolute inset-0 flex items-end border-b border-line-soft">
        {totals.map((total, index) => {
          const column: ColumnStyle = { "--column": `${(total / peak) * 100}%` };
          return (
            <span key={index} className="flex h-full min-w-0 flex-1 items-end justify-center px-px">
              <span
                data-bar={total}
                className={cn(
                  "flex h-(--column) w-full max-w-6 flex-col-reverse overflow-hidden rounded-t-xs transition-[height,opacity] duration-500 ease-(--ease-spring) starting:h-0 motion-reduce:transition-none",
                  total > 0 && "min-h-0.5",
                  active !== null && active !== index && "opacity-40",
                )}
                style={column}
              >
                {series.map(({ id, values, tone = "accent" }) => {
                  const share: SegmentStyle = { "--share": values[index] ?? 0 };
                  return (
                    <span
                      key={id}
                      data-series={id}
                      className={cn(
                        "basis-0 grow-(--share)",
                        (values[index] ?? 0) > 0 && "min-h-0.5",
                        DOT[tone],
                      )}
                      style={share}
                    />
                  );
                })}
              </span>
            </span>
          );
        })}
      </div>
    </ChartFrame>
  );
}
