import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";

import { ApiError } from "@/lib/api-error";
import { userFacingErrorMessage } from "@/lib/frontend-errors";
import { useI18n } from "@/lib/i18n";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useActivityLogTrace } from "@/lib/queries";
import type { ActivityLogEntry } from "@/types";
import { TraceWaterfall } from "./trace-waterfall";

function TraceLoadingSample() {
  return (
    <div className="space-y-2">
      <div className="h-20 rounded-card bg-muted" />
      <div className="h-16 rounded-card bg-muted" />
      <div className="h-16 rounded-card bg-muted" />
    </div>
  );
}

export function LogDrawerTraceTab({ entry, active }: { entry: ActivityLogEntry; active: boolean }) {
  const { t, language } = useI18n();
  const scope = useSessionScope();
  const traceQuery = useActivityLogTrace(scope, entry.trace_id, active);
  if (!active) return null;
  if (traceQuery.isPending) {
    return <MeasuredSkeleton label={t("Loading trace…")} sample={<TraceLoadingSample />} />;
  }
  if (traceQuery.error) {
    if (traceQuery.error instanceof ApiError && traceQuery.error.status === 404) {
      return <p className="text-sm text-ink-3">{t("No trace spans were found for this trace.")}</p>;
    }
    return (
      <Alert variant="destructive" className="items-center">
        <span className="min-w-0 flex-1">{userFacingErrorMessage(traceQuery.error, language)}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => void traceQuery.refetch()}>
          {t("Retry")}
        </Button>
      </Alert>
    );
  }
  return traceQuery.data ? (
    <TraceWaterfall trace={traceQuery.data} initialSpanId={entry.id} />
  ) : null;
}
