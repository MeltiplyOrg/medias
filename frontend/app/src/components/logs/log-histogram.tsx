import { useId, useMemo, useState } from "react";
import { RotateCw } from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";

import { useI18n } from "@/lib/i18n";
import type { ActivityLogHistogramResponse } from "@/types";
import {
  HistogramAxis,
  HistogramBars,
  HistogramSkeletonSample,
  HistogramSummaryStrip,
  HistogramTooltip,
} from "./log-histogram-parts";

function HistogramErrorCard({
  errorMessage,
  onRetry,
}: {
  errorMessage: string;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  return (
    <section
      aria-label={t("Activity summary")}
      className="rounded-card border border-line bg-surface p-3"
    >
      <Alert variant="destructive" className="items-center">
        <span className="min-w-0 flex-1">{errorMessage}</span>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RotateCw className="size-3.5" />
          {t("Retry")}
        </Button>
      </Alert>
    </section>
  );
}

export interface LogHistogramProps {
  histogram: ActivityLogHistogramResponse | undefined;
  loading: boolean;
  errorMessage: string | null;
  language: string;
  timeZone: string;
  onZoom: (start: string, end: string) => void;
  onFilterErrors: () => void;
  onRetry: () => void;
}

export function LogHistogram({
  histogram,
  loading,
  errorMessage,
  language,
  timeZone,
  onZoom,
  onFilterErrors,
  onRetry,
}: LogHistogramProps) {
  const { t } = useI18n();
  const tooltipId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const buckets = useMemo(() => histogram?.buckets ?? [], [histogram?.buckets]);
  const maxTotal = useMemo(() => Math.max(1, ...buckets.map((bucket) => bucket.total)), [buckets]);
  const activeBucket =
    activeIndex !== null && activeIndex >= 0 && activeIndex < buckets.length
      ? buckets[activeIndex]
      : undefined;

  if (loading && !histogram) {
    return (
      <MeasuredSkeleton
        label={t("Loading activity summary…")}
        sample={<HistogramSkeletonSample />}
      />
    );
  }
  if (errorMessage && !histogram) {
    return <HistogramErrorCard errorMessage={errorMessage} onRetry={onRetry} />;
  }
  if (!histogram) return null;

  return (
    <section
      aria-label={t("Activity summary")}
      className="rounded-card border border-line bg-surface p-3"
      data-histogram-source={histogram.source}
    >
      <HistogramSummaryStrip
        summary={histogram.summary}
        source={histogram.source}
        onFilterErrors={onFilterErrors}
      />
      <div className="relative mt-3">
        {activeBucket && activeIndex !== null && (
          <HistogramTooltip
            bucket={activeBucket}
            index={activeIndex}
            count={buckets.length}
            language={language}
            timeZone={timeZone}
            tooltipId={tooltipId}
          />
        )}
        <HistogramBars
          buckets={buckets}
          maxTotal={maxTotal}
          language={language}
          timeZone={timeZone}
          activeIndex={activeIndex}
          tooltipId={tooltipId}
          onActive={setActiveIndex}
          onZoom={onZoom}
        />
      </div>
      <HistogramAxis buckets={buckets} language={language} timeZone={timeZone} />
    </section>
  );
}
