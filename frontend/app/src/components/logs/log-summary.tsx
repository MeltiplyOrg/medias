import { useMemo, useState } from "react";
import { RotateCw } from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { BarChart, type BarSeries } from "@medias/ui/bar-chart";
import type { LinePoint } from "@medias/ui/line-chart";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { cn } from "@medias/ui/utils";

import { useI18n } from "@/lib/i18n";
import type { ActivityLogBucket, ActivityLogHistogramResponse } from "@/types";
import { formatLogClockTime, formatLogDuration, formatLogTimestamp } from "./log-filters";

const CLOCK_AXIS_UP_TO_MS = 2 * 86_400_000;

function axisPoints(
  buckets: readonly ActivityLogBucket[],
  language: string,
  timeZone: string,
): LinePoint[] {
  const first = buckets[0];
  const last = buckets[buckets.length - 1];
  const clock =
    first && last && Date.parse(last.end) - Date.parse(first.start) <= CLOCK_AXIS_UP_TO_MS;
  const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "short", timeZone });
  return buckets.map((bucket) => ({
    key: bucket.start,
    label: clock
      ? formatLogClockTime(bucket.start, language, timeZone)
      : day.format(new Date(bucket.start)),
  }));
}

function Totals({
  summary,
  onFilterErrors,
}: {
  summary: ActivityLogHistogramResponse["summary"];
  onFilterErrors: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <span className="font-medium text-ink">
        {t("{count} events", { count: summary.total_events })}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onFilterErrors}
        aria-label={t("Show failed events only")}
        className={cn(
          "h-6 min-h-0 px-1.5 text-xs font-normal tabular-nums pointer-coarse:min-h-11",
          summary.error_count > 0 ? "text-red hover:text-red" : "text-ink-2",
        )}
      >
        {t("{count} errors ({rate}%)", {
          count: summary.error_count,
          rate: (summary.error_rate * 100).toFixed(1),
        })}
      </Button>
      <span className="tabular-nums">
        {t("Avg {duration}", { duration: formatLogDuration(summary.avg_duration_ms) })}
      </span>
      {summary.p95_duration_ms !== null && (
        <span className="tabular-nums">
          {t("p95 {duration}", { duration: formatLogDuration(summary.p95_duration_ms) })}
        </span>
      )}
    </>
  );
}

function Reading({
  bucket,
  language,
  timeZone,
}: {
  bucket: ActivityLogBucket;
  language: string;
  timeZone: string;
}) {
  const { t } = useI18n();
  return (
    <>
      <span className="font-medium text-ink">
        {formatLogTimestamp(bucket.start, language, timeZone)} –{" "}
        {formatLogTimestamp(bucket.end, language, timeZone)}
      </span>
      <span className="tabular-nums">{t("{count} events", { count: bucket.total })}</span>
      <span className={cn("tabular-nums", bucket.failed > 0 && "text-red")}>
        {t("{count} errors", { count: bucket.failed })}
      </span>
    </>
  );
}

function SummarySample() {
  return (
    <div className="space-y-3 px-4 sm:px-6">
      <span className="block h-4 w-64 max-w-full rounded-chip bg-muted" />
      <span className="block h-24 rounded-control bg-muted" />
    </div>
  );
}

export interface LogSummaryProps {
  histogram: ActivityLogHistogramResponse | undefined;
  loading: boolean;
  errorMessage: string | null;
  language: string;
  timeZone: string;
  onZoom: (start: string, end: string) => void;
  onFilterErrors: () => void;
  onRetry: () => void;
}

export function LogSummary({
  histogram,
  loading,
  errorMessage,
  language,
  timeZone,
  onZoom,
  onFilterErrors,
  onRetry,
}: LogSummaryProps) {
  const { t } = useI18n();
  const [active, setActive] = useState<number | null>(null);
  const buckets = useMemo(() => histogram?.buckets ?? [], [histogram?.buckets]);
  const points = useMemo(
    () => axisPoints(buckets, language, timeZone),
    [buckets, language, timeZone],
  );
  const series = useMemo<BarSeries[]>(
    () => [
      { id: "errors", tone: "red", values: buckets.map((bucket) => bucket.failed) },
      { id: "events", values: buckets.map((bucket) => bucket.total - bucket.failed) },
    ],
    [buckets],
  );

  if (loading && !histogram) {
    return <MeasuredSkeleton label={t("Loading activity summary…")} sample={<SummarySample />} />;
  }
  if (errorMessage && !histogram) {
    return (
      <Alert variant="destructive" className="mx-4 items-center sm:mx-6">
        <span className="min-w-0 flex-1">{errorMessage}</span>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RotateCw className="size-3.5" aria-hidden="true" />
          {t("Retry")}
        </Button>
      </Alert>
    );
  }
  if (!histogram) return null;
  const hovered = active === null ? undefined : buckets[active];

  return (
    <section
      aria-label={t("Activity summary")}
      data-histogram-source={histogram.source}
      className="flex flex-col gap-2 px-4 pb-4 pt-1 sm:px-6"
    >
      <div
        aria-live="polite"
        className="flex min-h-6 flex-wrap items-center gap-x-4 text-xs text-ink-2 pointer-coarse:min-h-11"
      >
        {hovered ? (
          <Reading bucket={hovered} language={language} timeZone={timeZone} />
        ) : (
          <Totals summary={histogram.summary} onFilterErrors={onFilterErrors} />
        )}
      </div>
      <BarChart
        className="h-24"
        label={t("Activity histogram")}
        points={points}
        series={series}
        active={active}
        onActiveChange={setActive}
        onSelect={(index) => {
          const bucket = buckets[index];
          if (!bucket || bucket.total === 0) return;
          setActive(null);
          onZoom(bucket.start, bucket.end);
        }}
      />
    </section>
  );
}
