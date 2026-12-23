import { useMemo, useState } from "react";
import { Button } from "@medias/ui/button";
import { Card } from "@medias/ui/card";
import { MorphingText } from "@medias/ui/morphing-text";
import { LineChart } from "@medias/ui/line-chart";
import { cn } from "@medias/ui/utils";
import {
  formatAnalyticsCompact,
  formatAnalyticsInteger,
} from "@/components/analytics/analytics-helpers";
import { METRIC_ICONS } from "@/components/analytics/metric-icons";
import { useI18n } from "@/lib/i18n";
import { postAnalyticsColumns } from "./post-view-options";
import type { PostAnalyticsSummary } from "./posts-helpers";
import type { PostAnalyticsPoint } from "./post-analytics-history";

const MAX_POINTS = 30;
const TILE = "flex h-auto min-w-0 items-center justify-between gap-2 rounded-control px-2 py-1.5";

export type TimelineMetric = Exclude<keyof PostAnalyticsPoint, "timestamp">;

function useMetricLabels(): ReadonlyMap<string, string> {
  const { t } = useI18n();
  return new Map(postAnalyticsColumns(t).map((column) => [column.id, column.name]));
}

function sampled(data: readonly PostAnalyticsPoint[]): PostAnalyticsPoint[] {
  const length = Math.min(data.length, MAX_POINTS);
  return Array.from(
    { length },
    (_, index) => data[Math.ceil(((index + 1) * data.length) / length) - 1],
  );
}

export function PostMetrics({
  metrics,
  charted,
  selected,
  onSelect,
}: {
  metrics: PostAnalyticsSummary["metrics"];
  charted?: readonly string[];
  selected?: string;
  onSelect?: (metric: string) => void;
}) {
  const { language } = useI18n();
  const labels = useMetricLabels();
  const chartable = new Set(charted);
  return (
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
      {metrics.map(({ id, value }) => {
        const Icon = METRIC_ICONS[id];
        const content = (
          <>
            <span className="flex min-w-0 items-center gap-2 text-(length:--font-size-control) text-ink-3">
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{labels.get(id) ?? id}</span>
            </span>
            <span className="font-mono tabular-nums text-(length:--font-size-control) text-ink">
              <MorphingText value={value} locale={language} />
            </span>
          </>
        );
        return onSelect && chartable.has(id) ? (
          <Button
            key={id}
            type="button"
            variant="bare"
            aria-pressed={selected === id}
            className={cn(TILE, "hover:bg-hover aria-pressed:bg-accent-tint")}
            onClick={() => onSelect(id)}
          >
            {content}
          </Button>
        ) : (
          <div key={id} className={TILE}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

export function PostTimeline({
  data,
  metric,
}: {
  data: readonly PostAnalyticsPoint[];
  metric: TimelineMetric;
}) {
  const { language } = useI18n();
  const labels = useMetricLabels();
  const [active, setActive] = useState<number | null>(null);
  const { date, time, dateTime } = useMemo(
    () => ({
      date: new Intl.DateTimeFormat(language, { month: "short", day: "numeric" }),
      time: new Intl.DateTimeFormat(language, { timeStyle: "short" }),
      dateTime: new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }),
    }),
    [language],
  );
  const points = sampled(data);
  const sameDay =
    date.format(points[0].timestamp) === date.format(points[points.length - 1].timestamp);
  const axis = sameDay ? time : date;
  const shown = (active === null ? undefined : points[active]) ?? points[points.length - 1];
  return (
    <Card className="min-w-0 space-y-2 p-4">
      <p className="flex justify-between gap-2 text-xs text-ink-3">
        <span className="font-medium text-ink">{labels.get(metric)}</span>
        <span className="tabular-nums">
          {active !== null && `${formatAnalyticsInteger(shown[metric], language)} · `}
          {dateTime.format(shown.timestamp)}
        </span>
      </p>
      <LineChart
        label={labels.get(metric) ?? metric}
        active={active}
        onActiveChange={setActive}
        format={(value) => formatAnalyticsCompact(value, language)}
        className="h-36"
        points={points.map((point) => ({
          key: String(point.timestamp),
          label: axis.format(point.timestamp),
          value: point[metric],
        }))}
      />
    </Card>
  );
}

export function MeasurementTable({
  title,
  data,
  series,
}: {
  title: string;
  data: readonly PostAnalyticsPoint[];
  series: readonly TimelineMetric[];
}) {
  const { t, language } = useI18n();
  const labels = useMetricLabels();
  const dateTime = useMemo(
    () => new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }),
    [language],
  );
  return (
    <div className="sr-only">
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{t("Date")}</th>
            {series.map((key) => (
              <th key={key} scope="col">
                {labels.get(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((point) => (
            <tr key={point.timestamp}>
              <th scope="row">{dateTime.format(point.timestamp)}</th>
              {series.map((key) => (
                <td key={key}>{formatAnalyticsInteger(point[key], language)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
