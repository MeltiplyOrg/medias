import { Empty, EmptyDescription, EmptyTitle } from "@medias/ui/empty";

import { WorkspaceSurface } from "@/components/layout/workspace-surface";
import {
  LogsDialogSection,
  LogsDockSection,
  LogsSummarySection,
  LogsTableSection,
  LogsToolbarSection,
} from "./logs-sections";
import { LogsTableSkeleton } from "./logs-table";
import { useLogsPage } from "./use-logs-page";

export function LogsView() {
  const page = useLogsPage();
  if (page.workspace.isLoading) {
    return (
      <WorkspaceSurface title={page.t("Logs")}>
        <div className="py-3">
          <LogsTableSkeleton />
        </div>
      </WorkspaceSurface>
    );
  }
  if (!page.workspace.canReadLogs) {
    return (
      <WorkspaceSurface title={page.t("Logs")}>
        <Empty>
          <EmptyTitle>{page.t("You do not have permission to view logs")}</EmptyTitle>
          <EmptyDescription>
            {page.t("Ask a workspace admin to grant the logs:read permission for this workspace.")}
          </EmptyDescription>
        </Empty>
      </WorkspaceSurface>
    );
  }
  return (
    <WorkspaceSurface title={page.t("Logs")}>
      <LogsToolbarSection page={page} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-lenis-prevent>
        <LogsSummarySection page={page} />
        <LogsTableSection page={page} />
      </div>
      <LogsDockSection page={page} />
      <LogsDialogSection page={page} />
    </WorkspaceSurface>
  );
}
