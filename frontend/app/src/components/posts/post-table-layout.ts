import { useParentLayout } from "@/hooks/use-parent-layout";

export type PostTableLayout = "full" | "compact" | "stacked";

const FULL_FROM = 1500;
const COMPACT_FROM = 960;

export const POST_COLUMN_WIDTHS = {
  full: {
    status: "w-28",
    channels: "w-24",
    date: "w-28",
    profile: "w-32",
    metric: "w-24",
  },
  compact: {
    status: "w-24",
    channels: "w-24",
    date: "w-24",
    profile: "w-24",
    metric: "w-13",
  },
} as const;

export function postTableLayout(width: number): PostTableLayout {
  if (width === 0 || width >= FULL_FROM) return "full";
  return width >= COMPACT_FROM ? "compact" : "stacked";
}

export function usePostTableLayout() {
  return useParentLayout(postTableLayout);
}
