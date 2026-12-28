import { useMemo, useState } from "react";
import { Effect } from "effect";
import { toast } from "@medias/ui/toast";

import { ApiClientService, runFrontendEffect, type SessionScope } from "@/lib/effect";
import { getApiBaseUrl } from "@/lib/env";
import { userFacingErrorMessage } from "@/lib/frontend-errors";
import type { ActivityLogExportFormat } from "@/types";
import {
  buildActivityLogExportQuery,
  buildActivityLogQuery,
  buildLogsCurlCommand,
  buildLogsRequestUrl,
  queryString,
  type LogFilters,
  type LogTimeWindow,
} from "./log-filters";

type Translate = (message: string, values?: Record<string, string | number>) => string;

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function runExport(
  scope: SessionScope,
  filters: LogFilters,
  timeWindow: LogTimeWindow,
  format: ActivityLogExportFormat,
): Promise<Blob> {
  const query = buildActivityLogExportQuery(filters, timeWindow, format);
  return runFrontendEffect(
    scope,
    Effect.flatMap(ApiClientService, (api) => api.exportActivityLogs(query)),
  );
}

export function useLogActions(
  scope: SessionScope,
  filters: LogFilters,
  timeWindow: LogTimeWindow,
  language: Parameters<typeof userFacingErrorMessage>[1],
  t: Translate,
) {
  const [apiOpen, setApiOpen] = useState(false);
  const [exporting, setExporting] = useState<ActivityLogExportFormat | null>(null);
  const restQuery = useMemo(
    () => buildActivityLogQuery(filters, timeWindow),
    [filters, timeWindow],
  );
  const restPath = useMemo(() => {
    const search = queryString(restQuery);
    return `/api/v1/logs${search ? `?${search}` : ""}`;
  }, [restQuery]);
  const origin = getApiBaseUrl();
  const fullUrl = useMemo(
    () => buildLogsRequestUrl(origin, "/api/v1/logs", restQuery),
    [origin, restQuery],
  );
  const curlCommand = useMemo(() => buildLogsCurlCommand(fullUrl), [fullUrl]);
  const exportLogs = async (format: ActivityLogExportFormat) => {
    if (exporting !== null) return;
    setExporting(format);
    try {
      const blob = await runExport(scope, filters, timeWindow, format);
      const filename = `medias-logs-${new Date().toISOString().replace(/[:.]/g, "-")}.${format}`;
      downloadBlob(blob, filename);
      toast(t("Export started"), {
        description: t("Downloaded {filename}", { filename }),
        variant: "success",
      });
    } catch (cause) {
      toast(t("Export failed"), {
        description: userFacingErrorMessage(cause, language),
        variant: "error",
      });
    } finally {
      setExporting(null);
    }
  };
  return {
    apiOpen,
    setApiOpen,
    exporting,
    restPath,
    fullUrl,
    curlCommand,
    exportLogs: (format: ActivityLogExportFormat) => void exportLogs(format),
  };
}
