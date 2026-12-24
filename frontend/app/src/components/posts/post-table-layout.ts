import { useCallback, useState } from "react";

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
  const [layout, setLayout] = useState<PostTableLayout>("full");
  const ref = useCallback((table: HTMLTableElement | null) => {
    const frame = table?.parentElement;
    if (!frame || typeof ResizeObserver === "undefined") return;
    const measure = () => setLayout(postTableLayout(frame.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  return [ref, layout] as const;
}
