export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function weekdayNames(language: string, style: "long" | "short"): string[] {
  const formatter = new Intl.DateTimeFormat(language, { weekday: style, timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, weekday) =>
    formatter.format(new Date(Date.UTC(2023, 0, 1 + weekday))),
  );
}
