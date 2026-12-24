import { ScrollText } from "lucide-react";
import { Empty, EmptyDescription, EmptyIcon, EmptyTitle } from "@medias/ui/empty";

import { WorkspaceSurface } from "@/components/layout/workspace-surface";
import {
  LogsDialogSection,
  LogsSummarySection,
  LogsTableSection,
  LogsToolbarSection,
} from "./logs-sections";
import { LogsTableSkeleton } from "./logs-table-parts";
import { useLogsPage } from "./use-logs-page";

export function LogsView() {
  const page = useLogsPage();
  if (page.workspace.isLoading) {
    return (
      <WorkspaceSurface
        title={page.t("Logs")}
        description={page.t(
          "Search and inspect API requests, publishing traces, and workspace activity.",
        )}
      >
        <div className="px-4 py-3 sm:px-6">
          <LogsTableSkeleton />
        </div>
      </WorkspaceSurface>
    );
  }
  if (!page.workspace.canReadLogs) {
    return (
      <WorkspaceSurface
        title={page.t("Logs")}
        description={page.t(
          "Search and inspect API requests, publishing traces, and workspace activity.",
        )}
      >
        <Empty>
          <EmptyIcon>
            <ScrollText className="size-5" aria-hidden="true" />
          </EmptyIcon>
          <EmptyTitle>{page.t("You do not have permission to view logs")}</EmptyTitle>
          <EmptyDescription>
            {page.t("Ask a workspace admin to grant the logs:read permission for this workspace.")}
          </EmptyDescription>
        </Empty>
      </WorkspaceSurface>
    );
  }
  return (
    <WorkspaceSurface
      title={page.t("Logs")}
      description={page.t(
        "Search and inspect API requests, publishing traces, and workspace activity.",
      )}
    >
      <LogsToolbarSection page={page} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-lenis-prevent>
        <div className="flex flex-col gap-3 px-4 py-3 sm:px-6">
          <LogsSummarySection page={page} />
          <LogsTableSection page={page} />
        </div>
      </div>
      <LogsDialogSection page={page} />
    </WorkspaceSurface>
  );
}
