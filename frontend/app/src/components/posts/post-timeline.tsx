import { useMemo, useState } from "react";
import { Button } from "@medias/ui/button";
import { MorphingText } from "@medias/ui/morphing-text";
import { LineChart, SeriesSwatch, type LineSeries } from "@medias/ui/line-chart";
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
const LOG_SPREAD = 10;
const TILE = "flex h-auto min-w-0 flex-col items-stretch justify-start rounded-control px-2 py-1";

export type TimelineMetric = Exclude<keyof PostAnalyticsPoint, "timestamp">;

const ICON_TONES = {
  accent: "text-accent",
  deep: "text-series-deep",
  soft: "text-series-soft",
  context: "text-ink-3",
} as const;

const STYLES: Record<TimelineMetric, Pick<LineSeries, "tone" | "dashed">> = {
  views: { tone: "accent" },
  likes: { tone: "deep" },
  shares: { tone: "soft" },
  comments: { tone: "accent", dashed: true },
  impressions: { tone: "deep", dashed: true },
  reach: { tone: "soft", dashed: true },
};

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

interface SeriesToggles {
  charted: readonly TimelineMetric[];
  hidden: ReadonlySet<TimelineMetric>;
  onToggle: (metric: TimelineMetric) => void;
  onFocus: (metric: TimelineMetric | undefined) => void;
}

export function PostMetrics({
  metrics,
  toggles,
}: {
  metrics: PostAnalyticsSummary["metrics"];
  toggles?: SeriesToggles;
}) {
  const { language } = useI18n();
  const labels = useMetricLabels();
  return (
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
      {metrics.map(({ id, value }) => {
        const Icon = METRIC_ICONS[id];
        const series = toggles?.charted.find((key) => key === id);
        const on = !series || !toggles?.hidden.has(series);
        const content = (
          <span
            className={cn(
              "flex items-center justify-between gap-2 transition-opacity duration-300 motion-reduce:transition-none",
              !on && "opacity-55",
            )}
          >
            <span className="flex min-w-0 items-center gap-2 text-(length:--font-size-control) text-ink-3">
              <Icon
                className={cn(
                  "size-3.5 shrink-0 transition-colors duration-300 motion-reduce:transition-none",
                  series && on && ICON_TONES[STYLES[series].tone ?? "accent"],
                )}
                aria-hidden="true"
              />
              <span className="truncate">{labels.get(id) ?? id}</span>
            </span>
            <span className="font-mono tabular-nums text-(length:--font-size-control) text-ink">
              <MorphingText
                value={value}
                locale={language}
                accessibleValue={value.toLocaleString(language)}
              />
            </span>
          </span>
        );
        return toggles && series ? (
          <Button
            key={id}
            type="button"
            variant="bare"
            aria-pressed={on}
            className={cn(TILE, "hover:bg-hover")}
            onClick={() => toggles.onToggle(series)}
            onPointerEnter={() => toggles.onFocus(series)}
            onPointerLeave={() => toggles.onFocus(undefined)}
            onFocus={() => toggles.onFocus(series)}
            onBlur={() => toggles.onFocus(undefined)}
          >
            {content}
            <SeriesSwatch {...STYLES[series]} on={on} />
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

function spansMagnitudes(series: readonly LineSeries[]): boolean {
  const peaks = series.flatMap((item) => {
    const peak = item.hidden ? 0 : Math.max(...item.values);
    return peak > 0 ? [peak] : [];
  });
  return Math.max(...peaks) > Math.min(...peaks) * LOG_SPREAD;
}

function useAxisFormats(points: readonly PostAnalyticsPoint[]) {
  const { language } = useI18n();
  const formats = useMemo(
    () => ({
      date: new Intl.DateTimeFormat(language, { month: "short", day: "numeric" }),
      time: new Intl.DateTimeFormat(language, { timeStyle: "short" }),
      dateTime: new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }),
    }),
    [language],
  );
  const [first, last] = [points[0], points[points.length - 1]];
  const sameDay =
    !first || formats.date.format(first.timestamp) === formats.date.format(last.timestamp);
  return { axis: sameDay ? formats.time : formats.date, dateTime: formats.dateTime };
}

export function PostTimeline({
  metrics,
  data,
  charted,
}: {
  metrics: PostAnalyticsSummary["metrics"];
  data: readonly PostAnalyticsPoint[];
  charted: readonly TimelineMetric[];
}) {
  const { t, language } = useI18n();
  const [active, setActive] = useState<number | null>(null);
  const [focus, setFocus] = useState<TimelineMetric>();
  const [hidden, setHidden] = useState<ReadonlySet<TimelineMetric>>(() => new Set());
  const points = sampled(data);
  const { axis, dateTime } = useAxisFormats(points);
  const shown = (active === null ? undefined : points[active]) ?? points[points.length - 1];
  const series = charted.map((key) => ({
    id: key,
    ...STYLES[key],
    hidden: hidden.has(key),
    values: points.map((point) => (hidden.has(key) ? 0 : point[key])),
  }));
  const logarithmic = spansMagnitudes(series);
  const toggle = (key: TimelineMetric) =>
    setHidden((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const scrubbed =
    active === null || !shown
      ? metrics
      : metrics.map((metric) => {
          const key = charted.find((item) => item === metric.id);
          return key ? { ...metric, value: shown[key] } : metric;
        });
  return (
    <div className="min-w-0 space-y-3">
      <PostMetrics
        metrics={scrubbed}
        toggles={{ charted, hidden, onToggle: toggle, onFocus: setFocus }}
      />
      {charted.length > 0 && shown && (
        <div className="relative">
          <p className="absolute top-0 right-0 text-(length:--font-size-micro) tabular-nums text-ink-3">
            {dateTime.format(shown.timestamp)}
          </p>
          <LineChart
            label={t("Analytics")}
            active={active}
            onActiveChange={setActive}
            format={(value) => formatAnalyticsCompact(value, language)}
            logarithmic={logarithmic}
            ceilingNote={logarithmic ? t("Log scale") : undefined}
            focus={focus && !hidden.has(focus) ? focus : undefined}
            className="h-44"
            points={points.map((point) => ({
              key: String(point.timestamp),
              label: axis.format(point.timestamp),
            }))}
            series={series}
          />
        </div>
      )}
    </div>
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
