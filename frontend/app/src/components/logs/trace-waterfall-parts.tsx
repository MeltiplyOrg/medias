import { CheckCircle2, CircleSlash, Clock, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@medias/ui/button";
import { StatusPill } from "@medias/ui/status-pill";
import { cn } from "@medias/ui/utils";

import { useI18n } from "@/lib/i18n";
import { formatUsername } from "@/lib/format";
import type { ActivityLogEntry, ActivityLogTraceResponse } from "@/types";
import {
  formatLogClockTime,
  formatLogDuration,
  logCategoryLabel,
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
    case "green":
      return "bg-green";
    case "red":
      return "bg-red";
    case "orange":
      return "bg-orange";
    case "accent":
      return "bg-accent";
    case "neutral":
      return "bg-ink-3";
  }
}

function SpanStatusIcon({ status }: { status: ActivityLogEntry["status"] }) {
  const className = "size-3.5 shrink-0";
  if (status === "succeeded")
    return <CheckCircle2 className={cn(className, "text-green")} aria-hidden="true" />;
  if (status === "failed")
    return <XCircle className={cn(className, "text-red")} aria-hidden="true" />;
  if (status === "retrying")
    return <RefreshCw className={cn(className, "text-orange")} aria-hidden="true" />;
  if (status === "running")
    return <Loader2 className={cn(className, "animate-spin text-accent")} aria-hidden="true" />;
  if (status === "pending")
    return <Clock className={cn(className, "text-ink-3")} aria-hidden="true" />;
  return <CircleSlash className={cn(className, "text-ink-3")} aria-hidden="true" />;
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
    <section className="rounded-card border border-line bg-inset/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 text-sm font-semibold text-ink">
          {t("Trace {id}", { id: shortId(trace.trace_id, 12) })}
        </h3>
        <StatusPill tone={logTraceTone(trace.status)}>{traceStatusLabel}</StatusPill>
        <span className="ml-auto font-mono text-xs tabular-nums text-ink-2">
          {formatLogDuration(trace.total_duration_ms)}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
        <span>{t("{count} spans", { count: trace.span_count })}</span>
        <span aria-hidden="true">·</span>
        <span>
          {formatLogClockTime(trace.started_at, language, timeZone)} –{" "}
          {formatLogClockTime(trace.finished_at, language, timeZone)} {timeZone}
        </span>
      </div>
      <div
        className="mt-2 flex items-center justify-between font-mono text-[10px] text-ink-3"
        aria-hidden="true"
      >
        <span>0</span>
        <span>+{formatLogDuration(Math.round(trace.total_duration_ms / 2))}</span>
        <span>+{formatLogDuration(trace.total_duration_ms)}</span>
      </div>
      {trace.truncated && (
        <p className="mt-2 text-xs text-orange">
          {t("Showing the first {count} spans of this trace.", { count: trace.spans.length })}
        </p>
      )}
    </section>
  );
}

function SpanMainLine({
  status,
  title,
  serviceLabel,
  attempt,
  attemptText,
  duration,
}: {
  status: ActivityLogEntry["status"];
  title: string;
  serviceLabel: string;
  attempt: number;
  attemptText: string;
  duration: string;
}) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
      <SpanStatusIcon status={status} />
      <span className="rounded-chip bg-inset px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-2">
        {serviceLabel}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium text-ink">{title}</span>
      {attempt > 1 && (
        <span className="rounded-chip bg-orange-tint px-1.5 py-0.5 text-[10px] font-medium text-orange">
          {attemptText}
        </span>
      )}
      <span className="ml-auto shrink-0 font-mono tabular-nums text-ink-2">{duration}</span>
    </span>
  );
}

function SpanTrack({ left, width, tone }: { left: number; width: number; tone: LogTone }) {
  return (
    <span className="relative mt-2 block h-2.5 w-full overflow-hidden rounded-full bg-inset">
      <span
        data-span-bar=""
        style={{
          "--span-left": `${left}%`,
          "--span-width": `${width}%`,
        }}
        className={cn(
          "absolute top-0 left-(--span-left) h-full w-(--span-width) rounded-full transition-all duration-200",
          toneBarClass(tone),
        )}
      />
    </span>
  );
}

function SpanFooter({ span, statusLabel }: { span: ActivityLogEntry; statusLabel: string }) {
  const { t } = useI18n();
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-3">
      <span>{logCategoryLabel(span.category, t)}</span>
      {span.channel && (
        <span>{formatUsername(span.channel.username) ?? span.channel.display_name ?? "—"}</span>
      )}
      <span className="ml-auto">{statusLabel}</span>
    </span>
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
  const tone = logStatusTone(span.status);
  const spanStart = Date.parse(span.occurred_at) - traceStartMs;
  const left = Math.min(100, Math.max(0, (spanStart / totalMs) * 100));
  const width = Math.min(100 - left, Math.max(1.5, ((span.duration_ms ?? 0) / totalMs) * 100));
  const title = logEntryTitle(span);
  const serviceLabel = logServiceLabel(span.service, t);
  const statusLabel = logStatusPresentationLabel(presentation, t);
  const attemptText = span.attempt > 1 ? t("Attempt {number}", { number: span.attempt }) : "";
  const ariaLabel = t("{title}, {service}, {status}, {duration}{attempt}", {
    title,
    service: serviceLabel,
    status: statusLabel,
    duration: formatLogDuration(span.duration_ms),
    attempt: attemptText ? `, ${attemptText}` : "",
  });
  return (
    <Button
      type="button"
      variant="ghost"
      data-span-id={span.id}
      data-selected={selected ? "true" : "false"}
      aria-pressed={selected}
      aria-label={ariaLabel}
      onClick={() => onSelect(span.id)}
      className={cn(
        "flex h-auto w-full flex-col items-stretch justify-start gap-0 whitespace-normal rounded-control border p-2.5 text-left font-normal focus-visible:ring-2",
        selected
          ? "border-accent bg-accent-tint/60 hover:bg-accent-tint/60"
          : "border-line bg-surface hover:bg-hover",
      )}
    >
      <SpanMainLine
        status={span.status}
        title={title}
        serviceLabel={serviceLabel}
        attempt={span.attempt}
        attemptText={attemptText}
        duration={formatLogDuration(span.duration_ms)}
      />
      <SpanTrack left={left} width={width} tone={tone} />
      <SpanFooter span={span} statusLabel={statusLabel} />
    </Button>
  );
}

export function SelectedSpanCard({ span }: { span: ActivityLogEntry }) {
  const { t } = useI18n();
  const presentation = logEntryStatusPresentation(span);
  return (
    <section
      aria-label={t("Selected span")}
      className="rounded-card border border-line bg-surface p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-3">
          {t("Selected span")}
        </h4>
        <StatusPill tone={presentation.tone} className="ml-auto">
          {logStatusPresentationLabel(presentation, t)}
        </StatusPill>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div>
          <dt className="text-ink-3">{t("Service")}</dt>
          <dd className="font-mono text-ink">{logServiceLabel(span.service, t)}</dd>
        </div>
        <div>
          <dt className="text-ink-3">{t("Duration")}</dt>
          <dd className="font-mono tabular-nums text-ink">{formatLogDuration(span.duration_ms)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-ink-3">{t("Action")}</dt>
          <dd className="break-words font-medium text-ink">{logEntryTitle(span)}</dd>
        </div>
        {span.attempt > 1 && (
          <div>
            <dt className="text-ink-3">{t("Attempt")}</dt>
            <dd className="font-mono text-ink">{span.attempt}</dd>
          </div>
        )}
        {span.summary && (
          <div className="col-span-2">
            <dt className="text-ink-3">{t("Summary")}</dt>
            <dd className="break-words text-ink-2">{span.summary}</dd>
          </div>
        )}
        {(span.error_code || span.error_message) && (
          <div className="col-span-2">
            <dt className="text-ink-3">{t("Error")}</dt>
            <dd className="space-y-0.5 rounded-control border border-red/20 bg-red-tint p-2 text-red">
              {span.error_code && <div className="font-mono">{span.error_code}</div>}
              {span.error_message && <div className="break-words">{span.error_message}</div>}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
