import type { AnalyticsDashboard } from "@/types";

type Points = AnalyticsDashboard["followers"][number]["points"];

export function followerHistory(points: Points, start: string, end: string): Points {
  const [from, to] = [Date.parse(start), Date.parse(end)];
  const baseline = points.findLast((point) => Date.parse(point.captured_at) < from);
  const inRange = points.filter((point) => {
    const at = Date.parse(point.captured_at);
    return at >= from && at <= to;
  });
  return baseline ? [baseline, ...inRange] : inRange;
}

export function followerGain(points: Points, start: string): number {
  const startTime = Date.parse(start);
  const before = points.findLast((point) => Date.parse(point.captured_at) <= startTime);
  return (points.at(-1)?.followers ?? 0) - ((before ?? points[0])?.followers ?? 0);
}
