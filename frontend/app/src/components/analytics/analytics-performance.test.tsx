// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { performanceBuckets } from "./analytics-buckets";
import { AnalyticsOverviewPanel } from "./analytics-panels";
import type { AnalyticsDashboard, AnalyticsSummary } from "@/types";

afterEach(cleanup);

function day(date: string, views: number): AnalyticsDashboard["series"][number] {
  return {
    comments: views / 100,
    date,
    impressions: views,
    last_synced_at: `${date}T12:00:00Z`,
    likes: views / 10,
    platform: "facebook",
    posts: 1,
    reach: views,
    shares: views / 50,
    views,
  };
}

function reading(captured_at: string, followers: number) {
  return { captured_at, followers };
}

const summary: AnalyticsSummary = {
  by_platform: [],
  last_synced_at: "2026-10-13T12:00:00Z",
  partial: false,
  range: { end: "2026-10-31T00:00:00Z", start: "2026-10-01T00:00:00Z" },
  totals: {
    comments: 6,
    impressions: 600,
    likes: 60,
    post_count: 2,
    reach: 600,
    shares: 12,
    views: 600,
    watch_time_sec: 0,
  },
  unsupported_platforms: [],
};

const dashboard: AnalyticsDashboard = {
  accumulation: [],
  best_times: [],
  cohort: summary,
  followers: [
    {
      account_id: "e3000000-0000-4000-8000-000000000001",
      account_name: "Alpha Page",
      platform: "facebook",
      points: [
        reading("2026-09-30T23:00:00Z", 1000),
        reading("2026-10-05T12:00:00Z", 1700),
        reading("2026-10-13T12:00:00Z", 2500),
        reading("2026-12-01T12:00:00Z", 9000),
      ],
    },
  ],
  formats: [],
  platforms: [],
  range: summary.range,
  series: [day("2026-10-05", 200), day("2026-10-13", 400)],
  unavailable_metrics: [],
};

function renderPanel() {
  render(
    <AnalyticsOverviewPanel
      summary={summary}
      dashboard={dashboard}
      followers={{ current: 2500, gain: 1500, trend: [1000, 2500] }}
      posts={[]}
      metric="views"
      onViewAll={() => {}}
    />,
  );
}

const CARDS = ["Views", "Likes", "Comments", "Shares", "Published destinations", "Followers"];

describe("performance chart", () => {
  it("buckets every measure, counting followers from the reading before the range", () => {
    const [month, ...rest] = performanceBuckets(dashboard, "month", "en");
    expect(rest).toHaveLength(0);
    expect(month.values).toEqual({
      views: 600,
      likes: 60,
      comments: 6,
      shares: 12,
      posts: 2,
      followers: 1500,
    });
  });

  it("charts all six figures at once and turns each line off from its card", () => {
    renderPanel();
    const table = screen.getByRole("table", { name: "Performance over time" });
    expect(within(table).getAllByRole("columnheader")).toHaveLength(CARDS.length + 1);
    for (const card of CARDS) {
      expect(screen.getByRole("button", { name: `Show ${card}` })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    }
    fireEvent.click(screen.getByRole("button", { name: "Show Views" }));
    expect(screen.getByRole("button", { name: "Show Views" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "Show Likes" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows the scrubbed period on the cards and returns to the totals", async () => {
    renderPanel();
    const plot = screen.getByRole("group", { name: "Performance over time" });
    fireEvent.keyDown(plot, { key: "ArrowRight" });
    expect(await screen.findByLabelText("Views: 200")).toBeInTheDocument();
    expect(screen.getByLabelText("Followers: +700")).toBeInTheDocument();
    fireEvent.keyDown(plot, { key: "Escape" });
    fireEvent.pointerLeave(plot);
    expect(screen.getByLabelText("Views: 600")).toBeInTheDocument();
    expect(screen.getByLabelText("Followers: 2,500")).toBeInTheDocument();
  });

  it("regroups the whole chart", () => {
    renderPanel();
    const table = screen.getByRole("table", { name: "Performance over time" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    fireEvent.click(screen.getByRole("radio", { name: "Month" }));
    expect(within(table).getAllByRole("row")).toHaveLength(2);
  });
});
