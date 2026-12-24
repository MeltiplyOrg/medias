// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import {
  buildFollowerSeries,
  ContentFormatBreakdown,
  FollowerEvolutionChart,
  PlatformBreakdownTable,
  CohortChart,
} from "./analytics-insights";
import { BestTimes } from "./analytics-overview";
import type { AnalyticsDashboard } from "@/types";

beforeAll(() => {
  class ResizeObserverMock implements ResizeObserver {
    disconnect() {}
    observe() {}
    unobserve() {}
  }
  globalThis.ResizeObserver = ResizeObserverMock;
});

afterEach(() => {
  cleanup();
});

const fixture: AnalyticsDashboard = {
  accumulation: [
    { avg_engagement: 12, elapsed_hours: 1, observations: 3 },
    { avg_engagement: 45, elapsed_hours: 24, observations: 3 },
  ],
  best_times: [
    {
      avg_comments: 2,
      avg_engagement: 25,
      avg_likes: 20,
      avg_shares: 3,
      avg_views: 200,
      day_of_week: 1,
      hour: 14,
      posts: 3,
    },
    {
      avg_comments: 0,
      avg_engagement: 5,
      avg_likes: 5,
      avg_shares: 0,
      avg_views: 40,
      day_of_week: 2,
      hour: 9,
      posts: 1,
    },
  ],
  followers: [
    {
      account_id: "e3000000-0000-4000-8000-000000000001",
      account_name: "Alpha Page",
      platform: "facebook",
      points: [
        { captured_at: "2026-10-01T12:00:00Z", followers: 5000 },
        { captured_at: "2026-10-22T12:00:00Z", followers: 5200 },
      ],
    },
  ],
  formats: [
    {
      avg_engagement: 25,
      avg_views: 200,
      comments: 6,
      engagement: 75,
      format: "video",
      last_synced_at: "2026-10-22T12:00:00Z",
      likes: 60,
      posts: 3,
      shares: 9,
      views: 600,
    },
    {
      avg_engagement: 10,
      avg_views: 80,
      comments: 1,
      engagement: 10,
      format: "text",
      last_synced_at: "2026-10-20T12:00:00Z",
      likes: 8,
      posts: 1,
      shares: 1,
      views: 80,
    },
  ],
  platforms: [
    {
      clicks: null,
      comments: 6,
      engagement_rate: 0.125,
      follower_gain: 200,
      followers: 5200,
      impressions: 800,
      last_synced_at: "2026-10-22T12:00:00Z",
      likes: 60,
      platform: "facebook",
      posts: 3,
      reach: 500,
      saves: null,
      shares: 9,
      views: 600,
    },
  ],
  cohort: {
    by_platform: [
      {
        comments: 6,
        impressions: 800,
        last_synced_at: "2026-10-22T12:00:00Z",
        likes: 60,
        platform: "facebook",
        post_count: 3,
        reach: 500,
        shares: 9,
        views: 600,
        watch_time_sec: 0,
      },
    ],
    last_synced_at: "2026-10-22T12:00:00Z",
    partial: false,
    range: { end: "2026-10-22T23:59:59Z", start: "2026-10-01T00:00:00Z" },
    totals: {
      comments: 6,
      impressions: 800,
      likes: 60,
      post_count: 3,
      reach: 500,
      shares: 9,
      views: 600,
      watch_time_sec: 0,
    },
    unsupported_platforms: [],
  },
  range: { end: "2026-10-22T23:59:59Z", start: "2026-10-01T00:00:00Z" },
  series: [
    {
      comments: 2,
      date: "2026-10-05",
      impressions: 200,
      last_synced_at: "2026-10-05T12:00:00Z",
      likes: 20,
      platform: "facebook",
      posts: 1,
      reach: 150,
      shares: 3,
      views: 200,
    },
    {
      comments: 4,
      date: "2026-10-12",
      impressions: 600,
      last_synced_at: "2026-10-12T12:00:00Z",
      likes: 40,
      platform: "facebook",
      posts: 2,
      reach: 350,
      shares: 6,
      views: 400,
    },
  ],
  unavailable_metrics: ["saves", "clicks"],
};

describe("analytics insights dashboard components", () => {
  it("carries unsorted follower points forward by day", () => {
    const series = buildFollowerSeries(
      {
        ...fixture,
        followers: [
          {
            account_id: "e3000000-0000-4000-8000-000000000011",
            account_name: "Alpha Page",
            platform: "facebook",
            points: [
              { captured_at: "2026-10-03T12:00:00Z", followers: 30 },
              { captured_at: "2026-10-01T12:00:00Z", followers: 10 },
            ],
          },
          {
            account_id: "e3000000-0000-4000-8000-000000000012",
            account_name: "Beta Page",
            platform: "facebook",
            points: [{ captured_at: "2026-10-02T12:00:00Z", followers: 100 }],
          },
        ],
      },
      "en",
    );

    expect(series.data.map((row) => row.facebook)).toEqual([10, 110, 130]);
  });

  it("maps best times on a 7x24 grid and names the best slot", () => {
    render(<BestTimes dashboard={fixture} />);
    expect(screen.getByRole("heading", { name: "Best time to post" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Best time to post" })).toBeInTheDocument();
    const spoken = { selector: ".sr-only" };
    expect(screen.getByText("Mon 14:00", spoken)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Views" }));
    expect(screen.getByText("200", spoken)).toBeInTheDocument();
  });

  it("renders follower evolution and current/gain totals", () => {
    render(<FollowerEvolutionChart dashboard={fixture} />);
    expect(screen.getByRole("heading", { name: "Follower evolution" })).toBeInTheDocument();
    expect(screen.getByText("+200 in this range")).toBeInTheDocument();
  });

  it("counts the gain since the reading taken before the range", () => {
    render(
      <FollowerEvolutionChart
        dashboard={{
          ...fixture,
          followers: [
            {
              account_id: "e3000000-0000-4000-8000-000000000001",
              account_name: "Alpha Page",
              platform: "facebook",
              points: [
                {
                  captured_at: new Date(Date.parse(fixture.range.start) - 3_600_000).toISOString(),
                  followers: 1000,
                },
                {
                  captured_at: new Date(Date.parse(fixture.range.start) + 3_600_000).toISOString(),
                  followers: 1700,
                },
                { captured_at: fixture.range.end, followers: 2500 },
              ],
            },
          ],
        }}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Month" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent("1,500");
  });

  it("renders content format breakdown with relative bars and best badge", () => {
    render(<ContentFormatBreakdown dashboard={fixture} />);
    expect(screen.getByRole("heading", { name: "Content format breakdown" })).toBeInTheDocument();
    expect(screen.getByText("Video")).toBeInTheDocument();
    expect(screen.getByText("Text")).toBeInTheDocument();
    expect(screen.getByText("Best")).toBeInTheDocument();
  });

  it("renders platform breakdown table and hides always-null columns", () => {
    render(<PlatformBreakdownTable dashboard={fixture} />);
    expect(screen.getByText("12.5%")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Saves" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Clicks" })).not.toBeInTheDocument();
    expect(
      screen.getByText("Not tracked by the connected providers: Saves, Clicks."),
    ).toBeInTheDocument();
  });

  it("charts the chosen measure by publish date and regroups it", () => {
    render(<CohortChart dashboard={fixture} measure="views" />);
    expect(screen.getByRole("heading", { name: "Views by publish date" })).toBeInTheDocument();
    const table = within(screen.getByRole("table"));
    fireEvent.click(screen.getByRole("radio", { name: "Month" }));
    expect(table.getAllByRole("row")).toHaveLength(2);
    expect(table.getAllByRole("row")[1]).toHaveTextContent("600");
  });

  it("charts published destinations as the publishing cadence", () => {
    render(<CohortChart dashboard={fixture} measure="posts" />);
    expect(screen.getByRole("heading", { name: "Posts over time" })).toBeInTheDocument();
  });
});
