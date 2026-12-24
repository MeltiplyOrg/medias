import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@medias/ui/button";
import { SelectionCheckbox } from "@medias/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@medias/ui/select";
import { SortableTableHead, TableCell, TableHead, TableHeader, TableRow } from "@medias/ui/table";
import { METRIC_ICONS } from "@/components/analytics/metric-icons";
import { useI18n } from "@/lib/i18n";
import type { PostTableLayout } from "./post-table-layout";
import { nextPostSort, parsePostSort } from "./posts-helpers";
import type { PostAnalyticsColumn } from "./post-view-options";
import type { PostSortColumn, PostSortKey } from "./types";

export interface PostTableColumn {
  id: PostSortColumn;
  name: string;
  metric?: PostAnalyticsColumn["id"];
}

interface PostTableHeaderProps {
  layout: PostTableLayout;
  columns: readonly PostTableColumn[];
  sortKey: PostSortKey;
  onSortChange: (key: PostSortKey) => void;
  selection: React.ComponentProps<typeof SelectionCheckbox> | null;
}

function StackedSort({
  columns,
  sortKey,
  onSortChange,
}: Pick<PostTableHeaderProps, "columns" | "sortKey" | "onSortChange">) {
  const { t } = useI18n();
  const sort = parsePostSort(sortKey);
  const current = columns.find((column) => column.id === sort.column);
  const sortBy = (id: string) => {
    const column = columns.find((item) => item.id === id);
    if (column) onSortChange(nextPostSort(sortKey, column.id));
  };
  const Arrow = sort.ascending ? ArrowUp : ArrowDown;
  return (
    <TableHead className="h-11">
      <span className="flex items-center gap-1">
        <Select value={sort.column} onValueChange={sortBy}>
          <SelectTrigger aria-label={t("Sort")} className="h-8 w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {columns.map((column) => (
              <SelectItem key={column.id} value={column.id}>
                {column.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {current && (
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t("Sort by {metric}", { metric: current.name })}
            onClick={() => sortBy(current.id)}
          >
            <Arrow className="size-3.5" aria-hidden="true" />
          </Button>
        )}
      </span>
    </TableHead>
  );
}

function ColumnHead({
  column,
  layout,
  sortKey,
  onSortChange,
}: Pick<PostTableHeaderProps, "layout" | "sortKey" | "onSortChange"> & {
  column: PostTableColumn;
}) {
  const { t } = useI18n();
  const sort = parsePostSort(sortKey);
  const Icon = column.metric && layout === "compact" ? METRIC_ICONS[column.metric] : null;
  return (
    <SortableTableHead
      align={column.metric ? "right" : "left"}
      title={column.name}
      sorted={sort.column === column.id && (sort.ascending ? "ascending" : "descending")}
      aria-label={t("Sort by {metric}", { metric: column.name })}
      onSort={() => onSortChange(nextPostSort(sortKey, column.id))}
      buttonClassName="h-auto min-h-6 max-w-full whitespace-normal"
    >
      {Icon ? (
        <Icon className="size-3.5" aria-hidden="true" />
      ) : (
        <span className="min-w-0 hyphens-auto wrap-anywhere">{column.name}</span>
      )}
    </SortableTableHead>
  );
}

export function PostTableHeader({
  layout,
  columns,
  sortKey,
  onSortChange,
  selection,
}: PostTableHeaderProps) {
  return (
    <TableHeader>
      <TableRow>
        {selection ? (
          <TableHead className="pointer-coarse:h-11">
            <SelectionCheckbox {...selection} />
          </TableHead>
        ) : (
          <TableCell />
        )}
        {layout === "stacked" ? (
          <StackedSort columns={columns} sortKey={sortKey} onSortChange={onSortChange} />
        ) : (
          columns.map((column) => (
            <ColumnHead
              key={column.id}
              column={column}
              layout={layout}
              sortKey={sortKey}
              onSortChange={onSortChange}
            />
          ))
        )}
      </TableRow>
    </TableHeader>
  );
}
