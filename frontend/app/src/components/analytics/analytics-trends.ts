import { buildFollowerSeries } from "./analytics-insights";
import type { FollowerTotals } from "./metric-cards";
import type { Language } from "@/lib/i18n";
import type { AnalyticsDashboard } from "@/types";

const SERIES_MEASURES = ["views", "likes", "comments", "shares", "posts"] as const;

export function cohortTrends(dashboard: AnalyticsDashboard) {
  const days = [...new Set(dashboard.series.map((row) => row.date))].sort();
  const trends: Record<(typeof SERIES_MEASURES)[number], number[]> = {
    views: [],
    likes: [],
    comments: [],
    shares: [],
    posts: [],
  };
  for (const measure of SERIES_MEASURES) {
    const perDay = new Map<string, number>();
    for (const row of dashboard.series) {
      perDay.set(row.date, (perDay.get(row.date) ?? 0) + row[measure]);
    }
    let total = 0;
    for (const day of days) {
      total += perDay.get(day) ?? 0;
      trends[measure].push(total);
    }
  }
  return trends;
}

export function followerSummary(
  dashboard: AnalyticsDashboard,
  language: Language,
): (FollowerTotals & { trend: number[] }) | undefined {
  const { data, followerPlatforms } = buildFollowerSeries(dashboard, language);
  const rows = dashboard.platforms.filter((row) => row.followers !== null);
  if (followerPlatforms.length === 0 || rows.length === 0) return undefined;
  return {
    current: rows.reduce((sum, row) => sum + (row.followers ?? 0), 0),
    gain: rows.every((row) => row.follower_gain !== null)
      ? rows.reduce((sum, row) => sum + (row.follower_gain ?? 0), 0)
      : null,
    trend: data.map((point) =>
      followerPlatforms.reduce((sum, platform) => sum + Number(point[platform] ?? 0), 0),
    ),
  };
}
