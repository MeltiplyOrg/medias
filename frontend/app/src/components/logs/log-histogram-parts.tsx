import { Button } from "@medias/ui/button";
import { cn } from "@medias/ui/utils";

import { useI18n } from "@/lib/i18n";
import type { ActivityLogBucket, ActivityLogHistogramResponse } from "@/types";
import { formatLogClockTime, formatLogDuration, formatLogTimestamp } from "./log-filters";

function bucketWindowLabel(bucket: ActivityLogBucket, language: string, timeZone: string): string {
  const start = new Date(bucket.start);
  const end = new Date(bucket.end);
  const dateFormatter = new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    timeZone,
  });
  const timeFormatter = new Intl.DateTimeFormat(language, {
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    timeZone,
  });
  const sameDay =
    dateFormatter.format(start) === dateFormatter.format(end) &&
    formatLogClockTime(bucket.start, language, timeZone) <=
      formatLogClockTime(bucket.end, language, timeZone);
  if (sameDay) {
    return `${dateFormatter.format(start)} ${timeFormatter.format(start)}–${timeFormatter.format(end)}`;
  }
  return `${formatLogTimestamp(bucket.start, language, timeZone)} – ${formatLogTimestamp(bucket.end, language, timeZone)}`;
}

function bucketDateLabel(value: string, language: string, timeZone: string): string {
  return new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    timeZone,
  }).format(new Date(value));
}

export function HistogramSkeletonSample() {
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <div className="flex gap-4">
        <span className="h-4 w-24 rounded-chip bg-muted" />
        <span className="h-4 w-36 rounded-chip bg-muted" />
        <span className="h-4 w-32 rounded-chip bg-muted" />
      </div>
      <div className="mt-3 flex h-24 items-end gap-1" aria-hidden="true">
        {Array.from({ length: 32 }, (_, index) => (
          <span
            key={index}
            className="h-(--sample-height) flex-1 rounded-t-xs bg-muted"
            style={{ "--sample-height": `${20 + ((index * 37) % 70)}%` }}
          />
        ))}
      </div>
    </div>
  );
}

export function HistogramTooltip({
  bucket,
  index,
  count,
  language,
  timeZone,
  tooltipId,
}: {
  bucket: ActivityLogBucket;
  index: number;
  count: number;
  language: string;
  timeZone: string;
  tooltipId: string;
}) {
  const { t } = useI18n();
  const left = Math.min(88, Math.max(12, ((index + 0.5) / Math.max(count, 1)) * 100));
  return (
    <div
      id={tooltipId}
      role="tooltip"
      style={{ "--tooltip-left": `${left}%` }}
      className="pointer-events-none absolute -top-1 left-(--tooltip-left) z-20 w-56 -translate-x-1/2 -translate-y-full rounded-control border border-line bg-tooltip-bg px-2 py-1.5 text-[11px] leading-snug text-tooltip-fg shadow-overlay"
    >
      <div className="font-medium">{bucketWindowLabel(bucket, language, timeZone)}</div>
      <div className="text-tooltip-muted">
        {t("{count} events", { count: bucket.total })} ·{" "}
        {t("{count} errors", { count: bucket.failed })}
      </div>
      {bucket.total > 0 && (
        <div className="mt-0.5 text-tooltip-muted">{t("Zoom into this window")}</div>
      )}
    </div>
  );
}

function BucketBar({
  bucket,
  index,
  maxTotal,
  language,
  timeZone,
  active,
  tooltipId,
  onActive,
  onZoom,
}: {
  bucket: ActivityLogBucket;
  index: number;
  maxTotal: number;
  language: string;
  timeZone: string;
  active: boolean;
  tooltipId: string;
  onActive: (index: number | null) => void;
  onZoom: (start: string, end: string) => void;
}) {
  const { t } = useI18n();
  const total = bucket.total;
  const heightPercent = total > 0 ? Math.max(2, (total / maxTotal) * 100) : 0.75;
  const succeededPercent = total > 0 ? (bucket.succeeded / total) * 100 : 0;
  const failedPercent = total > 0 ? (bucket.failed / total) * 100 : 0;
  const otherPercent = total > 0 ? (bucket.other / total) * 100 : 0;
  const label = t("{window}: {total} events, {errors} errors. Zoom into this window.", {
    window: bucketWindowLabel(bucket, language, timeZone),
    total,
    errors: bucket.failed,
  });
  return (
    <div className="flex h-full min-w-0 flex-1 items-end">
      <Button
        type="button"
        variant="ghost"
        data-bucket-index={index}
        data-bucket-total={bucket.total}
        disabled={total === 0}
        aria-label={label}
        aria-describedby={active ? tooltipId : undefined}
        onMouseEnter={() => onActive(index)}
        onFocus={() => onActive(index)}
        onBlur={() => onActive(null)}
        onClick={() => onZoom(bucket.start, bucket.end)}
        style={{ "--bar-height": `${heightPercent}%` }}
        className={cn(
          "flex h-(--bar-height) w-full min-w-0 flex-col-reverse items-stretch justify-start overflow-hidden rounded-t-xs p-0 transition-opacity disabled:pointer-events-none disabled:opacity-100 focus-visible:ring-2",
          total > 0 ? "cursor-pointer hover:opacity-80" : "cursor-default bg-line",
        )}
      >
        {total > 0 && (
          <>
            {succeededPercent > 0 && (
              <span
                className="block h-(--segment-height) w-full bg-accent/70"
                style={{ "--segment-height": `${succeededPercent}%` }}
              />
            )}
            {failedPercent > 0 && (
              <span
                className="block h-(--segment-height) w-full bg-red"
                style={{ "--segment-height": `${failedPercent}%` }}
              />
            )}
            {otherPercent > 0 && (
              <span
                className="block h-(--segment-height) w-full bg-ink-3/45"
                style={{ "--segment-height": `${otherPercent}%` }}
              />
            )}
          </>
        )}
      </Button>
    </div>
  );
}

export function HistogramBars({
  buckets,
  maxTotal,
  language,
  timeZone,
  activeIndex,
  tooltipId,
  onActive,
  onZoom,
}: {
  buckets: ActivityLogBucket[];
  maxTotal: number;
  language: string;
  timeZone: string;
  activeIndex: number | null;
  tooltipId: string;
  onActive: (index: number | null) => void;
  onZoom: (start: string, end: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t("Activity histogram")}
      className="flex h-24 items-end gap-px"
      onMouseLeave={() => onActive(null)}
    >
      {buckets.map((bucket, index) => (
        <BucketBar
          key={bucket.start}
          bucket={bucket}
          index={index}
          maxTotal={maxTotal}
          language={language}
          timeZone={timeZone}
          active={activeIndex === index}
          tooltipId={tooltipId}
          onActive={onActive}
          onZoom={onZoom}
        />
      ))}
    </div>
  );
}

export function HistogramAxis({
  buckets,
  language,
  timeZone,
}: {
  buckets: ActivityLogBucket[];
  language: string;
  timeZone: string;
}) {
  const firstBucket = buckets[0];
  const middleBucket = buckets[Math.floor(buckets.length / 2)];
  const lastBucket = buckets[buckets.length - 1];
  return (
    <div className="mt-1 flex justify-between font-mono text-[10px] text-ink-3" aria-hidden="true">
      <span>{firstBucket ? bucketDateLabel(firstBucket.start, language, timeZone) : ""}</span>
      <span>{middleBucket ? bucketDateLabel(middleBucket.start, language, timeZone) : ""}</span>
      <span>{lastBucket ? bucketDateLabel(lastBucket.end, language, timeZone) : ""}</span>
    </div>
  );
}

export function HistogramSummaryStrip({
  summary,
  source,
  onFilterErrors,
}: {
  summary: ActivityLogHistogramResponse["summary"];
  source: "raw" | "rollup";
  onFilterErrors: () => void;
}) {
  const { t } = useI18n();
  const errorRate = (summary.error_rate * 100).toFixed(1);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
      <span className="font-medium text-ink">
        {t("{count} events", { count: summary.total_events })}
      </span>
      <span aria-hidden="true" className="text-ink-3">
        ·
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onFilterErrors}
        aria-label={t("Show failed events only")}
        className={cn(
          "h-auto min-h-0 rounded-chip px-1 py-0.5 text-xs font-normal tabular-nums hover:bg-red-tint",
          summary.error_count > 0 ? "font-medium text-red" : "text-ink-2",
        )}
      >
        {t("{count} errors ({rate}%)", { count: summary.error_count, rate: errorRate })}
      </Button>
      <span aria-hidden="true" className="text-ink-3">
        ·
      </span>
      <span className="tabular-nums">
        {t("Avg {duration}", { duration: formatLogDuration(summary.avg_duration_ms) })}
      </span>
      {summary.p95_duration_ms !== null && (
        <>
          <span aria-hidden="true" className="text-ink-3">
            ·
          </span>
          <span className="tabular-nums">
            {t("p95 {duration}", { duration: formatLogDuration(summary.p95_duration_ms) })}
          </span>
        </>
      )}
      <span className="ml-auto text-[10px] uppercase tracking-wide text-ink-3">
        {source === "rollup" ? t("Hourly rollup") : t("Raw events")}
      </span>
    </div>
  );
}
