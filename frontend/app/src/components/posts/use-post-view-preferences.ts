import { useState } from "react";
import { useChoicePreference, useSetPreference } from "@/lib/use-view-preference";
import { POST_COLLECTION_MODES } from "./post-view-options";
import type { PostGroupBy } from "./post-groups";
import { POST_SORT_COLUMNS, type PostSortKey, type PostViewMode } from "./types";

export const GRID_COLUMN_CHOICES = [2, 3, 4, 5] as const;
const GROUP_CHOICES: readonly PostGroupBy[] = ["none", "status", "profile"];
const SORT_CHOICES: readonly PostSortKey[] = POST_SORT_COLUMNS.flatMap((column): PostSortKey[] => [
  `${column}-asc`,
  `${column}-desc`,
]);

export function usePostViewPreferences(linkedViewMode: PostViewMode | undefined) {
  const [remembered, remember] = useChoicePreference<PostViewMode>(
    "posts-view",
    POST_COLLECTION_MODES,
    "grid",
  );
  const [linked, setLinked] = useState(linkedViewMode);
  const [sortKey, setSortKey] = useChoicePreference("posts-sort", SORT_CHOICES, "date-desc");
  const [columns, setColumns] = useChoicePreference<number>(
    "posts-columns",
    GRID_COLUMN_CHOICES,
    4,
  );
  const [groupBy, setGroupBy] = useChoicePreference("posts-group", GROUP_CHOICES, "none");
  const [hiddenColumns, toggleColumn] = useSetPreference("posts-hidden-columns");
  return {
    viewMode: linked ?? remembered,
    followViewLink: setLinked,
    setViewMode: (next: PostViewMode) => {
      setLinked(undefined);
      remember(next);
    },
    sortKey,
    setSortKey,
    columns,
    changeColumns: (update: (count: number) => number) => setColumns(update(columns)),
    groupBy,
    setGroupBy,
    hiddenColumns,
    toggleColumn,
  };
}
