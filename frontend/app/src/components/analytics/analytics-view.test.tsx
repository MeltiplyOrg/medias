// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TestMemoryRouter } from "@/test/router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { AnalyticsView } from "./analytics-view";
import type { AnalyticsSummary, PlatformMetrics } from "@/types";

const navigate = vi.hoisted(() => vi.fn<(options: { href: string; replace?: boolean }) => void>());
const invalidateQueries = vi.hoisted(() => vi.fn());
const setSelectedBrandProfileId = vi.hoisted(() => vi.fn());
const refetch = vi.hoisted(() => ({
  accounts: vi.fn(),
  capabilities: vi.fn(),
  posts: vi.fn(),
  dashboard: vi.fn(),
  summary: vi.fn(),
}));

type PlaceholderFlag = { isPlaceholderData?: boolean };

const state = vi.hoisted(() => ({
  selectedBrandProfileId: null as string | null,
  accounts: { data: [] as unknown[], error: null as Error | null, isPending: false },
  capabilities: {
    data: undefined as unknown[] | undefined,
    error: null as Error | null,
    isPending: false,
  },
  dashboard: {
    data: undefined as ReturnType<typeof dashboardFixture> | undefined,
    error: null as Error | null,
    isFetching: false,
    isPending: false,
    ...({} as PlaceholderFlag),
  },
  historical: {
    data: undefined as boolean | undefined,
  },
  posts: {
    data: undefined as ReturnType<typeof posts> | undefined,
    error: null as Error | null,
    isFetching: false,
    isPending: false,
  },
  searchParams: new URLSearchParams(),
  summary: {
    data: undefined as AnalyticsSummary | undefined,
    error: null as Error | null,
    isFetching: false,
    isPending: false,
  },
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => navigate,
}));
vi.mock("@/lib/navigation", () => ({
  usePathname: () => "/analytics",
  useRepeatedSearchParams: () => state.searchParams,
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries }),
}));
vi.mock("@/hooks/use-session-scope", () => ({
  useSessionScope: () => ({
    brandProfileId: state.selectedBrandProfileId,
    isSignedIn: true,
    workspaceId: "workspace-1",
  }),
}));
vi.mock("@/context/workspace.context", () => ({
  useWorkspace: () => ({
    brandProfiles: [],
    selectedBrandProfile: null,
    selectedBrandProfileId: state.selectedBrandProfileId,
    setSelectedBrandProfileId,
  }),
}));
vi.mock("@/lib/queries", () => ({
  usePlatformCapabilities: () => ({ ...state.capabilities, refetch: refetch.capabilities }),
  usePlatforms: () => ({ ...state.accounts, refetch: refetch.accounts }),
  useAnalyticsDashboard: () => ({
    ...state.dashboard,
    data: state.dashboard.data
      ? { ...state.dashboard.data, cohort: state.summary.data }
      : state.dashboard.data,
    refetch: refetch.dashboard,
  }),
  useAnalyticsPosts: () => ({ ...state.posts, refetch: refetch.posts }),
  usePostsById: () => [],
  useAnalyticsHistoricalPresence: () => state.historical,
}));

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

function capability(platform: string, analytics: boolean) {
  return {
    accepted_mime_types: [],
    analytics,
    asset_types: [],
    comments: false,
    connect_available: true,
    max_caption_length: null,
    max_file_size: null,
    max_hashtags: null,
    max_media_count: null,
    max_video_duration_sec: null,
    min_media_count: null,
    multi_asset_types: null,
    notes: [],
    platform,
    publish: true,
    reply: false,
  };
}

function platformRow(overrides: Partial<PlatformMetrics> = {}): PlatformMetrics {
  return {
    comments: 1,
    impressions: 0,
    last_synced_at: "2026-10-30T12:00:00Z",
    likes: 5,
    platform: "instagram",
    post_count: 1,
    reach: 0,
    shares: 1,
    views: 300,
    watch_time_sec: 0,
    ...overrides,
  };
}

function summary(overrides: Partial<AnalyticsSummary> = {}): AnalyticsSummary {
  return {
    by_platform: [platformRow()],
    last_synced_at: "2026-10-30T12:00:00Z",
    partial: false,
    range: { end: "2026-10-30T12:00:00Z", start: "2026-09-30T12:00:00Z" },
    totals: {
      comments: 1,
      impressions: 0,
      likes: 5,
      post_count: 1,
      reach: 0,
      shares: 1,
      views: 300,
      watch_time_sec: 0,
    },
    unsupported_platforms: [],
    ...overrides,
  };
}

function dashboardFixture() {
  return {
    range: { start: "2026-09-30T12:00:00Z", end: "2026-10-30T12:00:00Z" },
    series: [
      {
        date: "2026-10-18",
        platform: "instagram",
        posts: 1,
        views: 300,
        likes: 10,
        comments: 2,
        shares: 1,
        impressions: 0,
        reach: 0,
        last_synced_at: "2026-10-30T12:00:00Z",
      },
    ],
    best_times: [
      {
        day_of_week: 1,
        hour: 12,
        posts: 2,
        avg_views: 300,
        avg_likes: 10,
        avg_comments: 2,
        avg_shares: 1,
        avg_engagement: 13,
      },
    ],
    formats: [
      {
        format: "text",
        posts: 1,
        views: 300,
        likes: 10,
        comments: 2,
        shares: 1,
        engagement: 13,
        avg_views: 300,
        avg_engagement: 13,
        last_synced_at: "2026-10-30T12:00:00Z",
      },
    ],
    platforms: [
      {
        platform: "instagram",
        posts: 1,
        views: 300,
        likes: 10,
        comments: 2,
        shares: 1,
        impressions: 0,
        reach: 0,
        engagement_rate: 0.043,
        followers: 12400,
        follower_gain: 42,
        saves: null,
        clicks: null,
        last_synced_at: "2026-10-30T12:00:00Z",
      },
    ],
    followers: [
      {
        platform: "instagram",
        account_id: "e3000000-0000-4000-8000-000000000007",
        account_name: "Alpha IG",
        points: [{ captured_at: "2026-10-30T12:00:00Z", followers: 12400 }],
      },
    ],
    accumulation: [{ elapsed_hours: 24, avg_engagement: 13, observations: 1 }],
    unavailable_metrics: ["saves", "clicks"],
  };
}

function posts(overrides: Record<string, unknown> = {}) {
  return {
    has_more: false,
    limit: 10,
    offset: 0,
    posts: [
      {
        comments: 1,
        destination_count: 1,
        synced_destination_count: 1,
        excerpt: "Excerpt",
        last_synced_at: "2026-10-30T12:00:00Z",
        likes: 5,
        platforms: ["instagram"],
        post_id: "post-1",
        published_at: "2026-10-18T12:00:00Z",
        shares: 1,
        title: "Launch notes",
        unsupported_platforms: [],
        views: 300,
      },
    ],
    ...overrides,
  };
}

function connectedAccount(platform: string) {
  return { connection_status: "connected", platform };
}

function renderView() {
  return render(
    <TestMemoryRouter>
      <AnalyticsView />
    </TestMemoryRouter>,
  );
}

beforeEach(() => {
  state.selectedBrandProfileId = null;
  setSelectedBrandProfileId.mockReset();
  state.searchParams = new URLSearchParams();
  state.capabilities = {
    data: [capability("instagram", true), capability("threads", true)],
    error: null,
    isPending: false,
  };
  state.accounts = {
    data: [connectedAccount("instagram")],
    error: null,
    isPending: false,
  };
  state.dashboard = { data: dashboardFixture(), error: null, isFetching: false, isPending: false };
  state.summary = { data: summary(), error: null, isFetching: false, isPending: false };
  state.posts = { data: posts(), error: null, isFetching: false, isPending: false };
  state.historical = { data: false };
  navigate.mockReset();
  invalidateQueries.mockReset();
  Object.values(refetch).forEach((mock) => mock.mockReset());
});

afterEach(() => {
  cleanup();
});

function openView(name: string) {
  fireEvent.click(screen.getByRole("tab", { name }));
}

describe("analytics view", () => {
  it("keeps profile clearing available when that profile has no capable channels", () => {
    state.selectedBrandProfileId = "empty-profile";
    state.accounts.data = [];
    renderView();
    expect(
      screen.getByText(
        "No analytics-capable Channel is currently connected. Stored metrics remain visible, but they are no longer syncing.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(setSelectedBrandProfileId).toHaveBeenCalledWith(null);
  });

  it("normalizes invalid and repeated URL filters with a visible warning", async () => {
    state.searchParams = new URLSearchParams(
      "range=bogus&metric=likes&platform=threads&platform=instagram",
    );
    renderView();
    expect(navigate).toHaveBeenCalledWith({
      href: "/analytics?metric=likes&range=30d&platform=threads",
      replace: true,
    });
    expect(
      await screen.findByText(
        "Some filters in this analytics link were invalid or repeated. They were normalized to the values now shown in the URL.",
      ),
    ).toBeInTheDocument();
  });

  it("does not strip a platform filter while capabilities are unavailable", () => {
    state.capabilities = { data: undefined, error: new Error("offline"), isPending: false };
    state.searchParams = new URLSearchParams("range=bogus&platform=instagram");
    renderView();
    expect(navigate).toHaveBeenCalledWith({
      href: "/analytics?metric=views&range=30d&platform=instagram",
      replace: true,
    });
  });

  it("keeps stored metrics visible after the analytics channel is disconnected", () => {
    state.accounts.data = [];
    renderView();
    expect(screen.getByLabelText("Views: 300")).toBeInTheDocument();
    expect(screen.getAllByText("Launch notes").length).toBeGreaterThan(0);
    expect(
      screen.getByText(
        "No analytics-capable Channel is currently connected. Stored metrics remain visible, but they are no longer syncing.",
      ),
    ).toBeInTheDocument();
  });

  it("uses accurate first-use copy when no stored analytics exist", () => {
    state.accounts.data = [];
    state.summary = {
      data: summary({
        by_platform: [],
        last_synced_at: null,
        totals: { ...summary().totals, post_count: 0 },
      }),
      error: null,
      isFetching: false,
      isPending: false,
    };
    renderView();
    expect(screen.getByText("No analytics data yet.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Historical metrics remain visible here if a Channel is disconnected later.",
      ),
    ).toBeInTheDocument();
  });

  it("uses range-and-reconnect copy when disconnected history falls outside the range", () => {
    state.accounts.data = [];
    state.summary = {
      data: summary({
        by_platform: [],
        last_synced_at: null,
        totals: { ...summary().totals, post_count: 0 },
      }),
      error: null,
      isFetching: false,
      isPending: false,
    };
    state.historical = { data: true };
    renderView();
    expect(screen.getByText("No published posts in this range.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Try a longer range, or reconnect an analytics-capable Channel to resume syncing.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("No analytics data yet.")).not.toBeInTheDocument();
  });

  it("does not claim a missing Channel while references are loading or failed", () => {
    state.capabilities = { data: undefined, error: null, isPending: true };
    state.summary = {
      data: summary({ last_synced_at: null }),
      error: null,
      isFetching: false,
      isPending: false,
    };
    renderView();
    expect(screen.queryByText("No analytics-capable Channel connected")).not.toBeInTheDocument();
    cleanup();

    state.capabilities = {
      data: [capability("instagram", true)],
      error: null,
      isPending: false,
    };
    state.accounts = {
      data: [],
      error: new Error("Accounts unavailable"),
      isPending: false,
    };
    renderView();
    expect(screen.queryByText("No analytics-capable Channel connected")).not.toBeInTheDocument();
  });

  it("clears the profile and URL filters atomically while preserving the ranking metric", () => {
    state.selectedBrandProfileId = "profile-1";
    state.searchParams = new URLSearchParams(
      "account=e3000000-0000-4000-8000-000000000002&format=video&platform=instagram&range=7d&metric=likes",
    );
    renderView();
    fireEvent.click(screen.getByTitle("Reset filters"));
    expect(setSelectedBrandProfileId).toHaveBeenCalledWith(null);
    expect(navigate).toHaveBeenCalledOnce();
    const query = new URL(navigate.mock.lastCall?.[0].href ?? "", "https://medias.local")
      .searchParams;
    expect(query.get("metric")).toBe("likes");
    expect(query.get("range")).toBe("7d");
    expect(query.has("account")).toBe(false);
    expect(query.has("platform")).toBe(false);
    expect(query.has("format")).toBe(false);
  });

  it("switches the time range from the island dock, not the filter panel", () => {
    state.searchParams = new URLSearchParams("metric=views&range=30d");
    renderView();

    fireEvent.click(screen.getByRole("radio", { name: "Last 90 days" }));

    expect(navigate).toHaveBeenCalledWith({ href: "/analytics?metric=views&range=90d" });
    expect(screen.queryByRole("combobox", { name: "Range" })).not.toBeInTheDocument();
  });

  it("renders the cohort KPIs, coverage, chart, and ranked Posts", () => {
    state.summary = {
      data: summary({
        by_platform: [
          platformRow(),
          platformRow({
            comments: 0,
            last_synced_at: "2026-10-30T12:00:00Z",
            likes: 1,
            platform: "threads",
            post_count: 1,
            shares: 0,
            views: 80,
          }),
        ],
      }),
      error: null,
      isFetching: false,
      isPending: false,
    };
    renderView();
    expect(screen.getByRole("heading", { name: "Analytics" })).toBeInTheDocument();
    expect(screen.getByLabelText("Views: 300")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "About these numbers" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Top posts" })).toBeInTheDocument();
    openView("Breakdown");
    expect(screen.getByRole("heading", { name: "Engagement by platform" })).toBeInTheDocument();
  });

  it("omits the comparison card when the filter narrows to one platform", () => {
    state.searchParams = new URLSearchParams("metric=views&range=30d&platform=instagram");
    state.summary = {
      data: summary({
        by_platform: [platformRow(), platformRow({ platform: "threads", views: 80 })],
      }),
      error: null,
      isFetching: true,
      isPending: false,
    };
    renderView();
    openView("Breakdown");
    expect(
      screen.queryByRole("heading", { name: "Engagement by platform" }),
    ).not.toBeInTheDocument();
    openView("Posts");
    expect(screen.getByRole("heading", { name: "Top posts" })).toBeInTheDocument();
  });

  it("re-ranks from the Posts metric control", () => {
    renderView();
    openView("Posts");
    fireEvent.click(screen.getByRole("button", { name: "Sort by Likes" }));
    expect(navigate).toHaveBeenCalledWith({ href: "/analytics?metric=likes&range=30d" });
  });

  it("dims the previous numbers and blocks them while a filter loads", () => {
    state.dashboard = { ...state.dashboard, isPlaceholderData: true };
    renderView();
    const results = screen.getByRole("tabpanel").parentElement;
    expect(results).toHaveAttribute("aria-busy", "true");
    expect(results).toHaveAttribute("inert");
  });

  it("honors a shared range, metric, and platform from the URL", () => {
    state.searchParams = new URLSearchParams("range=7d&metric=comments&platform=threads");
    state.accounts = {
      data: [connectedAccount("instagram"), connectedAccount("threads")],
      error: null,
      isPending: false,
    };
    renderView();
    expect(screen.getByText(/Last 7 days · measured as of/)).toBeInTheDocument();
    openView("Posts");
    expect(screen.getByRole("button", { name: "Sort by Comments" }).closest("th")).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    expect(screen.getByRole("group", { name: "Platform" })).toHaveTextContent("Threads");
  });

  it("names unsupported platforms in a partial-data banner", () => {
    state.summary = {
      data: summary({ partial: true, unsupported_platforms: ["tiktok"] }),
      error: null,
      isFetching: false,
      isPending: false,
    };
    renderView();
    expect(
      screen.getByText("Partial data: no analytics are available for TikTok."),
    ).toBeInTheDocument();
  });

  it("links to Channels when no connected Channel reports analytics", () => {
    state.capabilities = {
      data: [capability("tiktok", false), capability("instagram", true)],
      error: null,
      isPending: false,
    };
    state.accounts = {
      data: [connectedAccount("tiktok")],
      error: null,
      isPending: false,
    };
    state.summary = {
      data: summary({
        by_platform: [],
        last_synced_at: null,
        totals: { ...summary().totals, post_count: 0 },
      }),
      error: null,
      isFetching: false,
      isPending: false,
    };
    renderView();
    expect(screen.getByText("No analytics data yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Channels" })).toHaveAttribute(
      "href",
      "/channels",
    );
  });

  it("does not direct users to connect providers when none report analytics", () => {
    state.capabilities = {
      data: [
        capability("tiktok", false),
        capability("youtube", false),
        capability("instagram", false),
        capability("facebook", false),
        capability("threads", false),
      ],
      error: null,
      isPending: false,
    };
    state.accounts = { data: [], error: null, isPending: false };
    renderView();

    expect(screen.getByText("No analytics-capable providers are configured.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ask the deployment administrator to configure a provider whose analytics support is available, then try again.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open Channels" })).not.toBeInTheDocument();
    expect(screen.queryByText("No analytics-capable Channel connected")).not.toBeInTheDocument();
    for (const platform of ["TikTok", "YouTube", "Instagram", "Facebook", "Threads"]) {
      expect(screen.queryByText(platform)).not.toBeInTheDocument();
    }
  });

  it("distinguishes no-posts, all-unsupported, and awaiting-first-sync cohorts", () => {
    state.summary = {
      data: summary({
        by_platform: [],
        last_synced_at: null,
        totals: { ...summary().totals, post_count: 0 },
      }),
      error: null,
      isFetching: false,
      isPending: false,
    };
    renderView();
    expect(screen.getByText("No published posts in this range.")).toBeInTheDocument();
    cleanup();

    state.summary = {
      data: summary({
        by_platform: [platformRow({ last_synced_at: null, platform: "youtube" })],
        partial: true,
        unsupported_platforms: ["youtube"],
      }),
      error: null,
      isFetching: false,
      isPending: false,
    };
    renderView();
    expect(
      screen.getByText("No analytics-capable published destinations in this range."),
    ).toBeInTheDocument();
    cleanup();

    state.summary = {
      data: summary({ by_platform: [platformRow({ last_synced_at: null })] }),
      error: null,
      isFetching: false,
      isPending: false,
    };
    renderView();
    expect(screen.getByText("Metrics appear after the first provider sync.")).toBeInTheDocument();
  });

  it("surfaces a retryable error without hiding the page header", () => {
    state.summary = { data: undefined, error: null, isFetching: false, isPending: false };
    state.dashboard = {
      data: undefined,
      error: new Error("Analytics are unavailable."),
      isFetching: false,
      isPending: false,
    };
    renderView();
    expect(screen.getByRole("heading", { name: "Analytics" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch.dashboard).toHaveBeenCalledOnce();
    expect(refetch.posts).toHaveBeenCalledOnce();
  });

  it("keeps a reference-query failure as an error, not missing-channel guidance", () => {
    state.capabilities = {
      data: [],
      error: new Error("Capabilities are unavailable."),
      isPending: false,
    };
    state.accounts = { data: [], error: null, isPending: false };
    state.summary = { data: undefined, error: null, isFetching: false, isPending: false };
    state.posts = { data: undefined, error: null, isFetching: false, isPending: false };
    renderView();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      screen.queryByText("No analytics-capable Channel is currently connected."),
    ).not.toBeInTheDocument();
  });
});
