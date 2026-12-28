import { CalendarDays, LayoutGrid, Table2 } from "lucide-react";
import type { Post } from "@/types";

export const POST_COLLECTION_MODES = ["table", "calendar", "grid"] as const;
export type PostCollectionMode = (typeof POST_COLLECTION_MODES)[number];
export const POST_VIEW_OPTIONS = {
  table: { label: "Table", icon: Table2 },
  calendar: { label: "Calendar", icon: CalendarDays },
  grid: { label: "Grid", icon: LayoutGrid },
} as const;

export const GRID_VIEWPORT_CLASS = "min-h-0 flex-1 overflow-y-auto px-4 pb-island pt-3.5 sm:px-6";
export const DEFAULT_GRID_COLUMN_CLASS = "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4";

export function postViewLabel(mode: PostCollectionMode, t: (message: string) => string): string {
  if (mode === "table") return t("Table");
  if (mode === "calendar") return t("Calendar");
  return t("Grid");
}

export interface PostAnalyticsColumn {
  id: keyof NonNullable<Post["analytics"]>;
  name: string;
}

const analyticsLabelMapCache = new WeakMap<
  (message: string) => string,
  ReadonlyMap<PostAnalyticsColumn["id"], string>
>();

export function postAnalyticsColumns(
  t: (message: string) => string,
): readonly PostAnalyticsColumn[] {
  return [
    { id: "likes", name: t("Likes") },
    { id: "comments", name: t("Comments") },
    { id: "shares", name: t("Shares") },
    { id: "saves", name: t("Saves") },
    { id: "clicks", name: t("Clicks") },
    { id: "views", name: t("Views") },
    { id: "impressions", name: t("Impressions") },
    { id: "reach", name: t("Reach") },
  ];
}

export function postAnalyticsLabelMap(
  t: (message: string) => string,
): ReadonlyMap<PostAnalyticsColumn["id"], string> {
  let cached = analyticsLabelMapCache.get(t);
  if (!cached) {
    cached = new Map(postAnalyticsColumns(t).map((column) => [column.id, column.name]));
    analyticsLabelMapCache.set(t, cached);
  }
  return cached;
}
