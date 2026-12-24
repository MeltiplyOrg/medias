// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { useLayoutEffect } from "react";
import { I18nProvider, useI18n } from "@/lib/i18n";
import { AnalyticsFilters } from "./analytics-toolbar";
import { MetricCards } from "./metric-cards";
import { PlatformEngagementChart } from "./platform-engagement-chart";
import { TopPostsTable } from "./top-posts-table";
import type { PostRow } from "@/components/posts/types";
import type { AnalyticsPostRow, AnalyticsSummary, PlatformMetrics } from "@/types";

beforeAll(() => {
  class ResizeObserverMock implements ResizeObserver {
    disconnect() {}
    observe() {}
    unobserve() {}
  }
  globalThis.ResizeObserver = ResizeObserverMock;
  window.matchMedia = (query: string): MediaQueryList => ({
    addEventListener: () => {},
    addListener: () => {},
    dispatchEvent: () => false,
    matches: false,
    media: query,
    onchange: null,
    removeEventListener: () => {},
    removeListener: () => {},
  });
});

afterEach(() => {
  cleanup();
});

function postRow(overrides: Partial<AnalyticsPostRow> = {}): AnalyticsPostRow {
  return {
    comments: 2,
    destination_count: 1,
    synced_destination_count: 1,
    excerpt: "A short excerpt",
    last_synced_at: "2026-10-20T12:00:00Z",
    likes: 10,
    platforms: ["instagram"],
    post_id: "post-1",
    published_at: "2026-10-18T12:00:00Z",
    shares: 1,
    title: "Launch notes",
    unsupported_platforms: [],
    views: 1200,
    ...overrides,
  };
}

function platformRow(overrides: Partial<PlatformMetrics> = {}): PlatformMetrics {
  return {
    comments: 1,
    impressions: 0,
    last_synced_at: "2026-10-20T12:00:00Z",
    likes: 5,
    platform: "instagram",
    post_count: 2,
    reach: 0,
    shares: 1,
    views: 300,
    watch_time_sec: 0,
    ...overrides,
  };
}

const totals: AnalyticsSummary["totals"] = {
  comments: 3,
  impressions: 0,
  likes: 15,
  post_count: 3,
  reach: 0,
  shares: 2,
  views: 1500,
  watch_time_sec: 0,
};

const filterProps = {
  accounts: [],
  brandProfiles: [],
  selectedBrandProfileId: null,
  onBrandProfileChange: vi.fn(),
  onResetFilters: vi.fn(),
  onAccountChange: vi.fn(),
  onFormatChange: vi.fn(),
  onPlatformChange: vi.fn(),
  onRangeChange: vi.fn(),
  platforms: ["instagram", "threads"] as const,
  selectedAccountId: undefined,
  selectedFormat: undefined,
  selectedPlatform: undefined,
};

function InGerman({ children }: { children: React.ReactNode }) {
  const { language, setLanguage } = useI18n();
  useLayoutEffect(() => setLanguage("de"), [setLanguage]);
  return language === "de" ? children : null;
}

describe("top posts localization", () => {
  it("formats destination counts in the active language", async () => {
    render(
      <I18nProvider>
        <InGerman>
          <TopPostsTable
            posts={[postRow({ destination_count: 1234, synced_destination_count: 1234 })]}
            media={new Map()}
            onInspect={() => {}}
            metric="views"
            start={0}
            peak={1}
            onMetricChange={vi.fn()}
          />
        </InGerman>
      </I18nProvider>,
    );
    expect((await screen.findAllByText(/1\.234/)).length).toBeGreaterThan(0);
  });
});

describe("analytics filters", () => {
  it("offers only the Filter control, with no reload or single-metric mode", () => {
    render(<AnalyticsFilters {...filterProps} />);
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Refresh/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Metric" })).not.toBeInTheDocument();
  });

  it("counts active filters and clears them all from one reset", () => {
    const onResetFilters = vi.fn();
    render(
      <AnalyticsFilters
        {...filterProps}
        selectedFormat="video"
        selectedPlatform="instagram"
        onResetFilters={onResetFilters}
      />,
    );
    expect(screen.getByRole("button", { name: /^Filter/ })).toHaveTextContent("2");
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(onResetFilters).toHaveBeenCalledOnce();
  });
});

describe("analytics KPI cards", () => {
  it("shows exact grouped values and their definitions", () => {
    render(<MetricCards totals={totals} />);
    expect(screen.getByLabelText("Views: 1,500")).toBeInTheDocument();
    expect(screen.getByLabelText("Published destinations: 3")).toBeInTheDocument();
  });

  it("compacts only eight-digit totals on narrow screens while keeping the exact value", () => {
    render(<MetricCards totals={{ ...totals, views: 10_458_000 }} />);
    expect(screen.getByLabelText("Views: 10,458,000")).toBeInTheDocument();
    expect(screen.getByText("10.5M")).toBeInTheDocument();
    const value = screen.getByTitle("10,458,000");
    expect(value.firstElementChild).toHaveClass("hidden", "sm:inline");
    expect(value.lastElementChild).toHaveClass("sm:hidden");
    for (const root of value.querySelectorAll("[torph-root]")) {
      expect(root).not.toHaveClass("hidden");
      expect(root).not.toHaveClass("sm:hidden");
    }
  });
});

describe("top posts table", () => {
  it("renders measured values, Partial, Not supported, and Awaiting sync honestly", () => {
    render(
      <TopPostsTable
        posts={[
          postRow(),
          postRow({
            last_synced_at: "2026-10-20T12:00:00Z",
            platforms: ["instagram", "tiktok"],
            post_id: "post-2",
            title: "Mixed",
            unsupported_platforms: ["tiktok"],
            views: 900,
          }),
          postRow({
            last_synced_at: null,
            platforms: ["tiktok"],
            post_id: "post-3",
            title: "Unsupported",
            unsupported_platforms: ["tiktok"],
          }),
          postRow({
            last_synced_at: null,
            platforms: ["instagram"],
            post_id: "post-4",
            title: "Awaiting",
          }),
        ]}
        media={new Map()}
        onInspect={() => {}}
        metric="views"
        start={0}
        peak={1200}
        onMetricChange={() => {}}
      />,
    );
    const [, first, mixed, unsupported, awaiting] = screen.getAllByRole("row");
    expect(first).toHaveTextContent("1,200");
    expect(within(mixed).getByText("Partial")).toBeInTheDocument();
    expect(within(unsupported).getByRole("cell", { name: "Not supported" })).toHaveAttribute(
      "colspan",
      "4",
    );
    expect(within(awaiting).getByRole("cell", { name: "Awaiting sync" })).toHaveAttribute(
      "colspan",
      "4",
    );
  });

  it("re-ranks from the sort control the card layout shows instead of column headers", async () => {
    const onMetricChange = vi.fn();
    render(
      <TopPostsTable
        posts={[postRow()]}
        media={new Map()}
        onInspect={() => {}}
        metric="views"
        start={0}
        peak={1200}
        onMetricChange={onMetricChange}
      />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Sort by Views" }));
    fireEvent.click(await screen.findByRole("option", { name: "Likes" }));
    expect(onMetricChange).toHaveBeenCalledExactlyOnceWith("likes");
  });

  it("opens a post once its details have arrived", () => {
    const onInspect = vi.fn();
    const gallery = (media: ReadonlyMap<string, PostRow>) => (
      <TopPostsTable
        posts={[postRow()]}
        media={media}
        onInspect={onInspect}
        metric="views"
        start={0}
        peak={1200}
        onMetricChange={() => {}}
      />
    );
    const view = render(gallery(new Map()));
    expect(screen.getByRole("button", { name: "Launch notes" })).toBeDisabled();
    view.rerender(
      gallery(
        new Map([
          [
            "post-1",
            {
              id: "post-1",
              date: "2026-10-18T12:00:00Z",
              status: "published",
              brandProfileId: "brand-1",
              channels: [],
            },
          ],
        ]),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Launch notes" }));
    expect(onInspect).toHaveBeenCalledWith("post-1");
  });

  it("re-ranks from the metric control and numbers rows from the page start", () => {
    const onMetricChange = vi.fn();
    render(
      <TopPostsTable
        posts={[postRow()]}
        media={new Map()}
        onInspect={() => {}}
        metric="views"
        start={9}
        peak={1200}
        onMetricChange={onMetricChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sort by Comments" }));
    expect(onMetricChange).toHaveBeenCalledWith("comments");
    const [, row] = screen.getAllByRole("row");
    expect(within(row).getAllByRole("cell")[0]).toHaveTextContent("10");
  });
});

describe("platform engagement chart", () => {
  it("stacks engagement in one chart and exposes the values as a table", () => {
    render(
      <PlatformEngagementChart
        rows={[
          platformRow(),
          platformRow({ last_synced_at: "2026-10-21T12:00:00Z", platform: "threads", views: 80 }),
          platformRow({ last_synced_at: null, platform: "facebook", post_count: 4, views: 0 }),
          platformRow({ platform: "tiktok", post_count: 2, views: 999 }),
        ]}
        rangeLabel="Last 30 days"
        unsupportedPlatforms={["tiktok"]}
      />,
    );
    const hiddenTable = screen.getByRole("table");
    expect(hiddenTable.closest(".sr-only")).not.toBeNull();
    expect(hiddenTable).not.toHaveClass("sr-only");
    const table = within(hiddenTable);
    const instagram = table.getByRole("row", { name: /Instagram/ });
    expect(
      within(instagram)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["5", "1", "1", "7", "2", "300"]);
    expect(table.queryByText("TikTok")).not.toBeInTheDocument();
    expect(screen.getByText("Awaiting first sync: Facebook")).toBeInTheDocument();
  });
});
