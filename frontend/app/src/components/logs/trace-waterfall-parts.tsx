import { Button } from "@medias/ui/button";
import { StatusPill } from "@medias/ui/status-pill";
import { cn } from "@medias/ui/utils";

import { useI18n } from "@/lib/i18n";
import type { ActivityLogEntry, ActivityLogTraceResponse } from "@/types";
import {
  formatLogClockTime,
  formatLogDuration,
  logEntryStatusPresentation,
  logEntryTitle,
  logServiceLabel,
  logStatusPresentationLabel,
  logStatusTone,
  logTraceTone,
  shortId,
  type LogTone,
} from "./log-filters";

function toneBarClass(tone: LogTone): string {
  switch (tone) {
    case "red":
      return "bg-red";
    case "orange":
      return "bg-orange";
    case "accent":
      return "bg-accent";
    case "green":
    case "neutral":
      return "bg-ink-3";
  }
}

export function TraceHeader({
  trace,
  language,
  timeZone,
}: {
  trace: ActivityLogTraceResponse;
  language: string;
  timeZone: string;
}) {
  const { t } = useI18n();
  const traceStatusLabel =
    trace.status === "succeeded"
      ? t("OK")
      : trace.status === "failed"
        ? t("Failed")
        : trace.status === "retrying"
          ? t("Retrying")
          : t("Running");
  return (
    <header className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 text-(length:--font-size-ui) font-semibold text-ink">
          {t("Trace {id}", { id: shortId(trace.trace_id, 12) })}
        </h3>
        <StatusPill tone={logTraceTone(trace.status)} variant="plain">
          {traceStatusLabel}
        </StatusPill>
        <span className="ml-auto font-mono text-xs tabular-nums text-ink-2">
          {formatLogDuration(trace.total_duration_ms)}
        </span>
      </div>
      <p className="flex flex-wrap gap-x-3 text-xs text-ink-3">
        <span>{t("{count} spans", { count: trace.span_count })}</span>
        <span>
          {formatLogClockTime(trace.started_at, language, timeZone)} –{" "}
          {formatLogClockTime(trace.finished_at, language, timeZone)} {timeZone}
        </span>
      </p>
      {trace.truncated && (
        <p className="text-xs text-orange">
          {t("Showing the first {count} spans of this trace.", { count: trace.spans.length })}
        </p>
      )}
    </header>
  );
}

function SpanDetail({ span }: { span: ActivityLogEntry }) {
  if (!span.summary && !span.error_code && !span.error_message) return null;
  return (
    <div className="space-y-1 px-2.5 pb-2.5 text-xs animate-in fade-in-0 slide-in-from-top-1 motion-reduce:animate-none">
      {span.summary && <p className="break-words text-ink-2">{span.summary}</p>}
      {(span.error_code || span.error_message) && (
        <p className="break-words text-red">
          {span.error_code && <span className="mr-2 font-mono">{span.error_code}</span>}
          {span.error_message}
        </p>
      )}
    </div>
  );
}

export function SpanRow({
  span,
  selected,
  traceStartMs,
  totalMs,
  onSelect,
}: {
  span: ActivityLogEntry;
  selected: boolean;
  traceStartMs: number;
  totalMs: number;
  onSelect: (spanId: string) => void;
}) {
  const { t } = useI18n();
  const presentation = logEntryStatusPresentation(span);
  const spanStart = Date.parse(span.occurred_at) - traceStartMs;
  const left = Math.min(100, Math.max(0, (spanStart / totalMs) * 100));
  const width = Math.min(100 - left, Math.max(1.5, ((span.duration_ms ?? 0) / totalMs) * 100));
  const title = logEntryTitle(span);
  const serviceLabel = logServiceLabel(span.service, t);
  const attemptText = span.attempt > 1 ? t("Attempt {number}", { number: span.attempt }) : "";
  const ariaLabel = t("{title}, {service}, {status}, {duration}{attempt}", {
    title,
    service: serviceLabel,
    status: logStatusPresentationLabel(presentation, t),
    duration: formatLogDuration(span.duration_ms),
    attempt: attemptText ? `, ${attemptText}` : "",
  });
  return (
    <div
      role={selected ? "region" : undefined}
      aria-label={selected ? t("Selected span") : undefined}
      className={cn("rounded-control transition-colors", selected && "bg-accent-tint")}
    >
      <Button
        type="button"
        variant="bare"
        data-span-id={span.id}
        data-selected={selected ? "true" : "false"}
        aria-pressed={selected}
        aria-label={ariaLabel}
        onClick={() => onSelect(span.id)}
        className="flex h-auto w-full flex-col items-stretch gap-1.5 whitespace-normal rounded-control p-2.5 text-left font-normal hover:bg-hover"
      >
        <span className="flex min-w-0 items-center gap-2 text-xs">
          <span className="min-w-0 truncate font-medium text-ink">{title}</span>
          <span className="shrink-0 text-ink-3">{serviceLabel}</span>
          {attemptText && <span className="shrink-0 text-orange">{attemptText}</span>}
          <span className="ml-auto shrink-0 font-mono tabular-nums text-ink-2">
            {formatLogDuration(span.duration_ms)}
          </span>
        </span>
        <span className="relative block h-1.5 w-full overflow-hidden rounded-full bg-inset">
          <span
            data-span-bar=""
            style={{ "--span-left": `${left}%`, "--span-width": `${width}%` }}
            className={cn(
              "absolute top-0 left-(--span-left) h-full w-(--span-width) rounded-full",
              toneBarClass(logStatusTone(span.status)),
            )}
          />
        </span>
      </Button>
      {selected && <SpanDetail span={span} />}
    </div>
  );
}
