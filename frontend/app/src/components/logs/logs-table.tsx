import {
  SortableTableHead,
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@medias/ui/table";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { cn } from "@medias/ui/utils";
import { Button } from "@medias/ui/button";
import { Empty, EmptyDescription, EmptyTitle } from "@medias/ui/empty";

import { useParentLayout } from "@/hooks/use-parent-layout";
import { useI18n } from "@/lib/i18n";
import type { ActivityLogEntry } from "@/types";
import type { LogSort } from "./log-filters";
import { LogsTableRow, type LogRowActions, type LogTableLayout } from "./logs-table-row";

const FULL_FROM = 800;
const COMPACT_FROM = 560;

function logTableLayout(width: number): LogTableLayout {
  if (width === 0 || width >= FULL_FROM) return "full";
  return width >= COMPACT_FROM ? "compact" : "stacked";
}

export interface LogsTableProps extends LogRowActions {
  entries: readonly ActivityLogEntry[];
  loading: boolean;
  stale: boolean;
  selectedEntryId: string | null;
  timeZone: string;
  sort: LogSort;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onSortTime: () => void;
  onSortDuration: () => void;
  onResetFilters: () => void;
}

function LogsColumns({ layout }: { layout: LogTableLayout }) {
  return (
    <colgroup>
      {layout !== "stacked" && (
        <>
          <col className="w-38 sm:w-40" />
          <col className="w-26" />
        </>
      )}
      <col />
      {layout === "full" && <col className="w-48" />}
      <col className="w-24" />
    </colgroup>
  );
}

function LogsHead({
  layout,
  sort,
  onSortTime,
  onSortDuration,
}: Pick<LogsTableProps, "sort" | "onSortTime" | "onSortDuration"> & { layout: LogTableLayout }) {
  const { t } = useI18n();
  const time = (
    <SortableTableHead
      sorted={
        sort === "occurred_at_asc"
          ? "ascending"
          : sort === "occurred_at_desc"
            ? "descending"
            : false
      }
      onSort={onSortTime}
      aria-label={t("Sort by time")}
    >
      {t("Time")}
    </SortableTableHead>
  );
  return (
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        {layout !== "stacked" && (
          <>
            {time}
            <TableHead>{t("Status")}</TableHead>
            <TableHead>{t("Activity")}</TableHead>
          </>
        )}
        {layout === "stacked" && time}
        {layout === "full" && <TableHead>{t("Brand & Channel")}</TableHead>}
        <SortableTableHead
          align="right"
          sorted={sort === "duration_desc" ? "descending" : false}
          onSort={onSortDuration}
          aria-label={t("Sort by duration")}
        >
          {t("Duration")}
        </SortableTableHead>
      </TableRow>
    </TableHeader>
  );
}

function LogsSample() {
  return (
    <div className="space-y-1.5 px-4 sm:px-6">
      {Array.from({ length: 8 }, (_, index) => (
        <span key={index} className="block h-11 rounded-control bg-muted" />
      ))}
    </div>
  );
}

export function LogsTableSkeleton() {
  const { t } = useI18n();
  return <MeasuredSkeleton label={t("Loading logs…")} sample={<LogsSample />} />;
}

function LogsTableFooter({
  count,
  hasMore,
  loadingMore,
  onLoadMore,
}: Pick<LogsTableProps, "hasMore" | "loadingMore" | "onLoadMore"> & { count: number }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-2 px-4 pt-4 pb-24 text-xs text-ink-3 sm:px-6">
      {hasMore && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? t("Loading…") : t("Load more")}
        </Button>
      )}
      <span>
        {hasMore ? t("Showing {count} logs", { count }) : t("All {count} logs loaded", { count })}
      </span>
    </div>
  );
}

export function LogsTable({
  entries,
  loading,
  stale,
  selectedEntryId,
  timeZone,
  sort,
  hasMore,
  loadingMore,
  onLoadMore,
  onSortTime,
  onSortDuration,
  onResetFilters,
  ...actions
}: LogsTableProps) {
  const { t } = useI18n();
  const [frameRef, layout] = useParentLayout(logTableLayout);
  if (loading && entries.length === 0) return <LogsTableSkeleton />;
  if (!loading && entries.length === 0) {
    return (
      <Empty>
        <EmptyTitle>{t("No logs match these filters")}</EmptyTitle>
        <EmptyDescription>
          {t("Try widening the time range or removing a filter.")}
        </EmptyDescription>
        <Button type="button" variant="outline" size="sm" onClick={onResetFilters}>
          {t("Reset filters")}
        </Button>
      </Empty>
    );
  }
  return (
    <div
      inert={stale}
      className={cn("transition-opacity motion-reduce:transition-none", stale && "opacity-50")}
    >
      <Table ref={frameRef} aria-label={t("Activity logs")}>
        <LogsColumns layout={layout} />
        <LogsHead
          layout={layout}
          sort={sort}
          onSortTime={onSortTime}
          onSortDuration={onSortDuration}
        />
        <TableBody>
          {entries.map((entry) => (
            <LogsTableRow
              key={entry.id}
              entry={entry}
              layout={layout}
              selected={selectedEntryId === entry.id}
              timeZone={timeZone}
              {...actions}
            />
          ))}
        </TableBody>
      </Table>
      <LogsTableFooter
        count={entries.length}
        hasMore={hasMore}
        loadingMore={loadingMore}
        onLoadMore={onLoadMore}
      />
    </div>
  );
}
