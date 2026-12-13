import type { AnalyticsRangePreset } from "@/types";

const ANALYTICS_RANGE_DAYS: Record<AnalyticsRangePreset, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "366d": 366,
};

export function isAnalyticsRangePreset(
  value: string | null | undefined,
): value is AnalyticsRangePreset {
  return value === "7d" || value === "30d" || value === "90d" || value === "366d";
}

export interface AnalyticsRangeWindow {
  end: string;
  start: string;
}

function subtractUtcYear(now: Date): Date {
  const year = now.getUTCFullYear() - 1;
  const month = now.getUTCMonth();
  const day = now.getUTCDate();
  const start = new Date(
    Date.UTC(
      year,
      month,
      1,
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds(),
      now.getUTCMilliseconds(),
    ),
  );
  const monthDays = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  start.setUTCDate(Math.min(day, monthDays));
  return start;
}

export function analyticsRangeWindow(
  range: AnalyticsRangePreset,
  now: Date = new Date(),
): AnalyticsRangeWindow {
  const end = now.getTime();
  const start =
    range === "366d"
      ? subtractUtcYear(now).getTime()
      : end - ANALYTICS_RANGE_DAYS[range] * 24 * 60 * 60 * 1_000;
  return {
    end: new Date(end).toISOString(),
    start: new Date(start).toISOString(),
  };
}
