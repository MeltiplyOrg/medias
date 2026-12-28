import { useState } from "react";

import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { useI18n } from "@/lib/i18n";
import type { ActivityLogTraceResponse } from "@/types";
import { SelectedSpanCard, SpanRow, TraceHeader } from "./trace-waterfall-parts";

export interface TraceWaterfallProps {
  trace: ActivityLogTraceResponse;
  initialSpanId?: string | null;
}

export function TraceWaterfall({ trace, initialSpanId = null }: TraceWaterfallProps) {
  const { t, language } = useI18n();
  const timeZone = usePublishingTimeZone();
  const [selection, setSelection] = useState({
    traceId: trace.trace_id,
    initialSpanId,
    selectedSpanId: initialSpanId,
  });
  let selectedSpanId = selection.selectedSpanId;
  if (selection.traceId !== trace.trace_id || selection.initialSpanId !== initialSpanId) {
    selectedSpanId = initialSpanId;
    setSelection({ traceId: trace.trace_id, initialSpanId, selectedSpanId: initialSpanId });
  }
  const traceStartMs = Date.parse(trace.started_at);
  const totalMs = Math.max(
    trace.finished_at ? Date.parse(trace.finished_at) - traceStartMs : 0,
    trace.total_duration_ms,
    1,
  );
  const selectedSpan =
    trace.spans.find((span) => span.id === selectedSpanId) ??
    trace.spans.find((span) => span.id === initialSpanId) ??
    trace.spans[0] ??
    null;

  return (
    <div className="space-y-4">
      <TraceHeader trace={trace} language={language} timeZone={timeZone} />
      {trace.spans.length === 0 ? (
        <p className="text-sm text-ink-3">{t("No spans were returned for this trace.")}</p>
      ) : (
        <div role="list" aria-label={t("Trace waterfall")} className="space-y-2">
          {trace.spans.map((span) => (
            <div role="listitem" key={span.id}>
              <SpanRow
                span={span}
                selected={selectedSpan?.id === span.id}
                traceStartMs={traceStartMs}
                totalMs={totalMs}
                onSelect={(spanId) =>
                  setSelection({ traceId: trace.trace_id, initialSpanId, selectedSpanId: spanId })
                }
              />
            </div>
          ))}
        </div>
      )}
      {selectedSpan && <SelectedSpanCard span={selectedSpan} />}
    </div>
  );
}
