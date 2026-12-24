// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { TooltipProvider } from "@medias/ui/tooltip";
import { I18nProvider } from "@/lib/i18n";
import { toLocalDateKey } from "./posts-helpers";
import { CalendarAgenda } from "./calendar-agenda";
import type { CalendarDayCell, PostRow } from "./types";
import { useCalendarFormats } from "./use-calendar-formats";

const fullDay = new Intl.DateTimeFormat("en", { dateStyle: "full" });
const date = new Date(2026, 9, 23);
const second = new Date(2026, 9, 24);
const cell = (day: Date): CalendarDayCell => ({
  date: day,
  dayNumber: day.getDate(),
  isCurrentMonth: true,
});

function post(id: string, hour: number, caption = ""): PostRow {
  const at = new Date(2026, 9, 23, hour).toISOString();
  return {
    id,
    date: at,
    status: "scheduled",
    channels: caption
      ? [
          {
            id: `${id}-channel`,
            postId: id,
            publishDate: at,
            status: "scheduled",
            caption,
            attachments: [],
          },
        ]
      : [],
    brandProfileId: "profile",
  };
}

type Overrides = Partial<ComponentProps<typeof CalendarAgenda>> & { posts?: PostRow[] };

function Agenda({ posts = [], ...overrides }: Overrides) {
  const formats = useCalendarFormats("en", "UTC");
  const postsByDay = new Map<string, PostRow[]>();
  for (const row of posts) {
    const key = toLocalDateKey(new Date(row.date));
    postsByDay.set(key, [...(postsByDay.get(key) ?? []), row]);
  }
  const days = [cell(date), cell(second)];
  return (
    <CalendarAgenda
      mode="month"
      periodKey="October 2026"
      days={days}
      weekDays={Array.from({ length: 7 }, (_, index) => cell(new Date(2026, 9, 19 + index)))}
      formats={formats}
      postsByDay={postsByDay}
      today={toLocalDateKey(date)}
      openDate={null}
      isLoading={false}
      canSchedule={false}
      selectionActive={false}
      formatTime={(value) => formats.time.format(new Date(value))}
      onScheduleDate={() => {}}
      onViewDetails={() => {}}
      {...overrides}
    />
  );
}

const renderAgenda = (props: Overrides) =>
  render(
    <I18nProvider>
      <TooltipProvider>
        <Agenda {...props} />
      </TooltipProvider>
    </I18nProvider>,
  );

afterEach(cleanup);

describe("Calendar on a narrow surface", () => {
  it("lists the picked day's posts under the month and opens one", () => {
    const onViewDetails = vi.fn();
    const onScheduleDate = vi.fn();
    renderAgenda({
      posts: [post("probe", 8, "Status probe")],
      onViewDetails,
      onScheduleDate,
      canSchedule: true,
    });

    const picked = fullDay.format(second);
    fireEvent.click(screen.getByRole("button", { name: `View posts on ${picked}` }));
    expect(screen.getByRole("region", { name: picked })).toHaveTextContent("Nothing scheduled");
    fireEvent.click(screen.getByRole("button", { name: `Schedule post on ${picked}` }));
    expect(onScheduleDate).toHaveBeenCalledWith(second);

    fireEvent.click(screen.getByRole("button", { name: `View posts on ${fullDay.format(date)}` }));
    fireEvent.click(screen.getByRole("button", { name: /Status probe/ }));
    expect(onViewDetails).toHaveBeenCalledWith("probe");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("starts on the linked day, and leaves it behind with its month", () => {
    const linked = renderAgenda({ openDate: second });
    expect(
      screen.getByRole("button", { name: `View posts on ${fullDay.format(second)}` }),
    ).toHaveAttribute("aria-pressed", "true");
    linked.unmount();

    renderAgenda({
      periodKey: "November 2026",
      days: [cell(new Date(2026, 10, 2))],
      openDate: second,
    });
    expect(screen.getByRole("button", { name: /View posts on/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows the week as one section per day with every post", () => {
    renderAgenda({
      mode: "week",
      posts: Array.from({ length: 8 }, (_, index) => post(`busy-${index}`, 8 + index)),
    });

    const day = screen.getByRole("region", { name: fullDay.format(date) });
    expect(within(day).getAllByRole("button", { name: /Untitled post/ })).toHaveLength(8);
    expect(screen.getAllByText("Nothing scheduled")).toHaveLength(6);
  });
});
