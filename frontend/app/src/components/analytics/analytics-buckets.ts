import type { Language } from "@/lib/i18n";
import type { AnalyticsDashboard } from "@/types";
import type { Measure } from "./metric-cards";

export const GROUPINGS = ["day", "week", "month"] as const;

export type Grouping = (typeof GROUPINGS)[number];

export const MEASURES = [
  "views",
  "likes",
  "comments",
  "shares",
  "posts",
  "followers",
] as const satisfies readonly Measure[];

export interface PerformanceBucket {
  key: string;
  label: string;
  values: Record<Measure, number>;
}

const BUCKET_MONTH_FORMATS = new Map<Language, Intl.DateTimeFormat>();
export const BUCKET_DAY_FORMATS = new Map<Language, Intl.DateTimeFormat>();

export function cachedDateFormat(
  cache: Map<Language, Intl.DateTimeFormat>,
  language: Language,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  let formatter = cache.get(language);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, options);
    cache.set(language, formatter);
  }
  return formatter;
}

function bucketStart(date: string, grouping: Grouping): string {
  const value = new Date(`${date}T00:00:00Z`);
  if (grouping === "month") {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1))
      .toISOString()
      .slice(0, 10);
  }
  if (grouping === "week") {
    const day = value.getUTCDay();
    const offset = day === 0 ? -6 : 1 - day;
    value.setUTCDate(value.getUTCDate() + offset);
    return value.toISOString().slice(0, 10);
  }
  return date;
}

function bucketLabel(date: string, grouping: Grouping, language: Language): string {
  const value = new Date(`${date}T00:00:00Z`);
  if (grouping === "month") {
    return cachedDateFormat(BUCKET_MONTH_FORMATS, language, {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(value);
  }
  return cachedDateFormat(BUCKET_DAY_FORMATS, language, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(value);
}

function followerGains(dashboard: AnalyticsDashboard): [day: string, gain: number][] {
  const startTime = Date.parse(dashboard.range.start);
  const endDay = dashboard.range.end.slice(0, 10);
  return dashboard.followers.flatMap((account) => {
    const points = account.points.toSorted((left, right) =>
      left.captured_at.localeCompare(right.captured_at),
    );
    const byDay = new Map(
      points
        .filter((point) => Date.parse(point.captured_at) >= startTime)
        .map((point) => [point.captured_at.slice(0, 10), point.followers]),
    );
    let previous = points.findLast((point) => Date.parse(point.captured_at) < startTime)?.followers;
    const gains: [string, number][] = [];
    for (const [day, followers] of byDay) {
      if (day > endDay) continue;
      if (previous !== undefined) gains.push([day, followers - previous]);
      previous = followers;
    }
    return gains;
  });
}

export function performanceBuckets(
  dashboard: AnalyticsDashboard,
  grouping: Grouping,
  language: Language,
): PerformanceBucket[] {
  const buckets = new Map<string, Record<Measure, number>>();
  const bucketFor = (date: string) => {
    const key = bucketStart(date, grouping);
    let values = buckets.get(key);
    if (!values) {
      values = { views: 0, likes: 0, comments: 0, shares: 0, posts: 0, followers: 0 };
      buckets.set(key, values);
    }
    return values;
  };
  for (const row of dashboard.series) {
    const values = bucketFor(row.date);
    values.views += row.views;
    values.likes += row.likes;
    values.comments += row.comments;
    values.shares += row.shares;
    values.posts += row.posts;
  }
  for (const [day, gain] of followerGains(dashboard)) bucketFor(day).followers += gain;
  return [...buckets]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, values]) => ({ key, label: bucketLabel(key, grouping, language), values }));
}
