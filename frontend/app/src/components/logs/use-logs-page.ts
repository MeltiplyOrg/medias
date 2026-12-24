import { toast } from "@medias/ui/toast";

import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import { defaultLogFilters, type LogFilters } from "./log-filters";
import { useLogActions } from "./use-logs-actions";
import { useLogsData, useLogTimeWindow } from "./use-logs-data";
import { useLogsDrawer } from "./use-logs-drawer";
import { useLogsFilters } from "./use-logs-filters";
import { useLogsLiveControls, useLogsLiveEntries } from "./use-logs-live";

function notifyInvalidTokens(
  t: (message: string, values?: Record<string, string | number>) => string,
  tokens: string[],
) {
  toast(t("Some filters were not recognized"), {
    description: tokens.join(", "),
    variant: "error",
  });
}

export function useLogsPage() {
  const { t, language } = useI18n();
  const workspace = useWorkspace();
  const scope = useSessionScope();
  const timeZone = usePublishingTimeZone();
  const canReadLogs = Boolean(workspace.canReadLogs);
  const { filters, updateFilters } = useLogsFilters(
    Boolean(workspace.isLoading || workspace.canReadAudit),
  );
  const { timeWindow, refreshWindow } = useLogTimeWindow(filters);
  const controls = useLogsLiveControls();
  const data = useLogsData(scope, filters, timeWindow, canReadLogs);
  const live = useLogsLiveEntries({
    scope,
    filters,
    timeWindow,
    baseEntries: data.baseEntries,
    hasMore: data.logsQuery.hasNextPage === true,
    newestCursor: data.newestCursor,
    liveBaselineReady: data.liveBaselineReady,
    baseKey: data.baseKey,
    canReadLogs,
    controls,
  });
  const drawer = useLogsDrawer(live.entries);
  const actions = useLogActions(scope, filters, timeWindow, language, t);
  const changeFilters = (next: LogFilters) => {
    if (next.sort === "duration_desc") live.setLiveEnabled(false);
    updateFilters(next);
  };
  const resetFilters = () => {
    live.setLivePaused(false);
    updateFilters(defaultLogFilters());
  };
  const refreshAll = () => {
    if (!refreshWindow()) return;
    void data.logsQuery.refetch();
    void data.histogramQuery.refetch();
  };
  const filterByTrace = (traceId: string) => {
    changeFilters({
      ...defaultLogFilters(),
      range: filters.range,
      from: filters.from,
      to: filters.to,
      traceId,
    });
    drawer.closeDrawer();
  };
  const onInvalidTokens = (tokens: string[]) => notifyInvalidTokens(t, tokens);
  return {
    t,
    language,
    workspace,
    timeZone,
    filters,
    updateFilters: changeFilters,
    resetFilters,
    refreshAll,
    timeWindow,
    data,
    live,
    drawer,
    actions,
    filterByTrace,
    notifyInvalidTokens: onInvalidTokens,
  };
}

export type LogsPageModel = ReturnType<typeof useLogsPage>;
