import { useMemo } from "react";

export function useCalendarFormats(language: string, timeZone: string) {
  return useMemo(
    () => ({
      date: new Intl.DateTimeFormat(language, { dateStyle: "full" }),
      month: new Intl.DateTimeFormat(language, { month: "long", year: "numeric" }),
      short: new Intl.DateTimeFormat(language, { month: "short", day: "numeric" }),
      weekday: new Intl.DateTimeFormat(language, { weekday: "short" }),
      fanDate: new Intl.DateTimeFormat(language, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
      time: new Intl.DateTimeFormat(language, {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
    }),
    [language, timeZone],
  );
}

export type CalendarFormats = ReturnType<typeof useCalendarFormats>;
