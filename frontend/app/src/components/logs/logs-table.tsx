import {
  SortableTableHead,
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@medias/ui/table";

import { useI18n } from "@/lib/i18n";
import type { ActivityLogEntry } from "@/types";
import type { LogSort } from "./log-filters";
import {
  LogsEmptyState,
  LogsTableFooter,
  LogsTableRow,
  LogsTableSkeleton,
} from "./logs-table-parts";

export interface LogsTableProps {
  entries: readonly ActivityLogEntry[];
  loading: boolean;
  selectedEntryId: string | null;
  timeZone: string;
  sort: LogSort;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onOpenEntry: (entry: ActivityLogEntry) => void;
  onOpenTrace: (entry: ActivityLogEntry) => void;
  onFilterStatus: (entry: ActivityLogEntry) => void;
  onFilterBrand: (entry: ActivityLogEntry) => void;
  onFilterChannel: (entry: ActivityLogEntry) => void;
  onSortTime: () => void;
  onSortDuration: () => void;
  onResetFilters: () => void;
}

function LogsTableHead({
  sort,
  onSortTime,
  onSortDuration,
}: {
  sort: LogSort;
  onSortTime: () => void;
  onSortDuration: () => void;
}) {
  const { t } = useI18n();
  const timeSort =
    sort === "occurred_at_asc" ? "ascending" : sort === "occurred_at_desc" ? "descending" : false;
  const durationSort = sort === "duration_desc" ? "descending" : false;
  return (
    <TableHeader>
      <TableRow>
        <SortableTableHead
          className="w-32"
          sorted={timeSort}
          onSort={onSortTime}
          aria-label={t("Sort by time")}
        >
          {t("Time")}
        </SortableTableHead>
        <TableHead className="w-20">{t("Status")}</TableHead>
        <TableHead>{t("Activity")}</TableHead>
        <TableHead className="w-28">{t("Platform")}</TableHead>
        <TableHead className="w-44">{t("Brand & Channel")}</TableHead>
        <TableHead className="w-24">{t("Trace")}</TableHead>
        <SortableTableHead
          className="w-24"
          align="right"
          sorted={durationSort}
          onSort={onSortDuration}
          aria-label={t("Sort by duration")}
        >
          {t("Duration")}
        </SortableTableHead>
      </TableRow>
    </TableHeader>
  );
}

export function LogsTable({
  entries,
  loading,
  selectedEntryId,
  timeZone,
  sort,
  hasMore,
  loadingMore,
  onLoadMore,
  onOpenEntry,
  onOpenTrace,
  onFilterStatus,
  onFilterBrand,
  onFilterChannel,
  onSortTime,
  onSortDuration,
  onResetFilters,
}: LogsTableProps) {
  const { t } = useI18n();
  if (loading && entries.length === 0) return <LogsTableSkeleton />;
  if (!loading && entries.length === 0) return <LogsEmptyState onResetFilters={onResetFilters} />;

  return (
    <div className="flex min-h-0 flex-col">
      <div className="overflow-x-auto" data-lenis-prevent>
        <div className="min-w-[900px]">
          <Table aria-label={t("Activity logs")}>
            <LogsTableHead sort={sort} onSortTime={onSortTime} onSortDuration={onSortDuration} />
            <TableBody>
              {entries.map((entry) => (
                <LogsTableRow
                  key={entry.id}
                  entry={entry}
                  selected={selectedEntryId === entry.id}
                  timeZone={timeZone}
                  onOpenEntry={onOpenEntry}
                  onOpenTrace={onOpenTrace}
                  onFilterStatus={onFilterStatus}
                  onFilterBrand={onFilterBrand}
                  onFilterChannel={onFilterChannel}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
      <LogsTableFooter
        count={entries.length}
        hasMore={hasMore}
        loadingMore={loadingMore}
        onLoadMore={onLoadMore}
      />
    </div>
  );
}
