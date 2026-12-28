import { RotateCw } from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";

import { userFacingErrorMessage } from "@/lib/frontend-errors";
import { LogDetailDrawer } from "./log-detail-drawer";
import { logEntryStatusPresentation } from "./log-filters";
import { LogRangeDock } from "./log-range-dock";
import { LogSummary } from "./log-summary";
import { LogsApiDialog } from "./logs-api-dialog";
import { LogsTable } from "./logs-table";
import { LogsToolbar } from "./logs-toolbar";
import type { LogsPageModel } from "./use-logs-page";

export function LogsToolbarSection({ page }: { page: LogsPageModel }) {
  return (
    <LogsToolbar
      filters={page.filters}
      timeWindow={page.timeWindow}
      brandProfiles={page.workspace.brandProfiles}
      channels={page.workspace.integrations}
      apiKeys={page.data.apiKeys}
      apiKeysLoading={page.data.apiKeysQuery.isPending}
      canReadAudit={Boolean(page.workspace.canReadAudit)}
      exporting={page.actions.exporting}
      refreshing={page.data.logsQuery.isFetching || page.data.histogramQuery.isFetching}
      onChange={page.updateFilters}
      onReset={page.resetFilters}
      onResetZoom={() => page.updateFilters({ ...page.filters, from: null, to: null })}
      onOpenApi={() => page.actions.setApiOpen(true)}
      onRefresh={page.refreshAll}
      onExport={page.actions.exportLogs}
      onInvalidSearchTokens={page.notifyInvalidTokens}
    />
  );
}

export function LogsDockSection({ page }: { page: LogsPageModel }) {
  return (
    <LogRangeDock
      range={page.filters.range}
      zoomed={page.timeWindow.zoomed}
      onRangeChange={(range) =>
        page.updateFilters({ ...page.filters, range, from: null, to: null })
      }
      liveEnabled={page.live.liveEnabled}
      livePaused={page.live.livePaused}
      liveUnavailable={page.filters.sort === "duration_desc"}
      onToggleLive={page.live.toggleLive}
    />
  );
}

export function LogsSummarySection({ page }: { page: LogsPageModel }) {
  const error = page.data.histogramQuery.error;
  return (
    <LogSummary
      histogram={page.data.histogramQuery.data}
      loading={page.data.histogramQuery.isPending}
      errorMessage={error ? userFacingErrorMessage(error, page.language) : null}
      language={page.language}
      timeZone={page.timeZone}
      onZoom={(start, end) => page.updateFilters({ ...page.filters, from: start, to: end })}
      onFilterErrors={() => page.updateFilters({ ...page.filters, statuses: ["failed"] })}
      onRetry={() => void page.data.histogramQuery.refetch()}
    />
  );
}

function filterByStatus(
  page: LogsPageModel,
  entry: Parameters<typeof logEntryStatusPresentation>[0],
) {
  const info = logEntryStatusPresentation(entry);
  page.updateFilters(
    info.kind === "http"
      ? { ...page.filters, httpStatus: info.label }
      : { ...page.filters, statuses: [entry.status] },
  );
}

export function LogsTableSection({ page }: { page: LogsPageModel }) {
  const { t, language } = page;
  const error = page.data.logsQuery.error;
  const message = error ? userFacingErrorMessage(error, language) : null;
  const showError =
    Boolean(message) && page.live.entries.length === 0 && !page.data.logsQuery.isPending;
  if (showError) {
    return (
      <Alert variant="destructive" className="mx-4 items-center sm:mx-6">
        <span className="min-w-0 flex-1">{message}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void page.data.logsQuery.refetch()}
        >
          <RotateCw className="size-3.5" aria-hidden="true" />
          {t("Retry")}
        </Button>
      </Alert>
    );
  }
  return (
    <LogsTable
      entries={page.live.entries}
      loading={page.data.logsQuery.isPending}
      stale={page.data.logsQuery.isPlaceholderData}
      selectedEntryId={page.drawer.selectedEntry?.id ?? null}
      timeZone={page.timeZone}
      sort={page.filters.sort}
      hasMore={page.data.logsQuery.hasNextPage === true}
      loadingMore={page.data.logsQuery.isFetchingNextPage}
      onLoadMore={() => void page.data.logsQuery.fetchNextPage()}
      onOpenEntry={page.drawer.openEntry}
      onOpenTrace={page.drawer.openTrace}
      onFilterStatus={(entry) => filterByStatus(page, entry)}
      onFilterBrand={(entry) => {
        if (entry.brand_profile) {
          page.updateFilters({ ...page.filters, brandProfileId: entry.brand_profile.id });
        }
      }}
      onFilterChannel={(entry) => {
        if (entry.channel) {
          page.updateFilters({ ...page.filters, platformAccountId: entry.channel.id });
        }
      }}
      onSortTime={() =>
        page.updateFilters({
          ...page.filters,
          sort: page.filters.sort === "occurred_at_asc" ? "occurred_at_desc" : "occurred_at_asc",
        })
      }
      onSortDuration={() =>
        page.updateFilters({
          ...page.filters,
          sort: page.filters.sort === "duration_desc" ? "occurred_at_desc" : "duration_desc",
        })
      }
      onResetFilters={page.resetFilters}
    />
  );
}

export function LogsDialogSection({ page }: { page: LogsPageModel }) {
  return (
    <>
      <LogsApiDialog
        open={page.actions.apiOpen}
        onOpenChange={page.actions.setApiOpen}
        restPath={page.actions.restPath}
        curlCommand={page.actions.curlCommand}
        fullUrl={page.actions.fullUrl}
      />
      <LogDetailDrawer
        entry={page.drawer.selectedEntry}
        tab={page.drawer.drawerTab}
        onTabChange={page.drawer.setDrawerTab}
        onClose={page.drawer.closeDrawer}
        onFilterTrace={page.filterByTrace}
      />
    </>
  );
}
