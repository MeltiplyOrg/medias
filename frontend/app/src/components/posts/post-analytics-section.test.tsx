// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { PostAnalyticsSection } from "./post-analytics-section";
import type { PostAnalyticsSummary } from "./posts-helpers";

const state = vi.hoisted(() => ({
  isPending: false,
  isError: false,
  refetch: vi.fn(),
  data: [
    {
      snapshots: [
        {
          id: "s1",
          distribution_id: "d1",
          post_id: "p1",
          likes: 12,
          comments: 2,
          shares: 3,
          views: 250,
          reach: 100,
          impressions: 300,
          watch_time_sec: 0,
          snapshot_at: "2026-07-01T10:00:00Z",
        },
      ],
    },
  ],
}));
vi.mock("@/hooks/use-session-scope", () => ({
  useSessionScope: () => ({ isSignedIn: true, workspaceId: "w1" }),
}));
vi.mock("@/lib/queries", () => ({ usePostAnalyticsHistory: () => state }));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterAll(() => vi.unstubAllGlobals());

const summary: PostAnalyticsSummary = {
  awaiting: false,
  channels: [
    {
      id: "d1",
      label: "YouTube",
      platform: "youtube",
      analytics: {
        likes: 12,
        comments: 2,
        shares: 3,
        views: 250,
        reach: 100,
        impressions: 300,
        saves: null,
        clicks: null,
      },
    },
  ],
  metrics: [{ id: "views", value: 250 }],
  untracked: ["saves", "clicks"],
  visible: true,
};
const measured = [...state.data[0].snapshots];
afterEach(() => {
  cleanup();
  state.data[0].snapshots = [...measured];
  state.isError = false;
  state.isPending = false;
  state.refetch.mockClear();
});

describe("Post analytics timelines", () => {
  it("exposes engagement and exposure measurements separately, including a single snapshot", () => {
    render(<PostAnalyticsSection analytics={summary} />);
    const engagement = screen.getByRole("table", { name: "Engagement over time" });
    expect(within(engagement).getByRole("cell", { name: "12" })).toBeInTheDocument();
    expect(within(engagement).getByRole("cell", { name: "2" })).toBeInTheDocument();
    expect(within(engagement).getByRole("cell", { name: "3" })).toBeInTheDocument();
    const exposure = screen.getByRole("table", { name: "Reach & impressions over time" });
    expect(within(exposure).getByRole("cell", { name: "100" })).toBeInTheDocument();
    expect(within(exposure).getByRole("cell", { name: "300" })).toBeInTheDocument();
    expect(within(exposure).getByRole("columnheader", { name: "Views" })).toBeInTheDocument();
    expect(within(exposure).getByRole("cell", { name: "250" })).toBeInTheDocument();
  });
  it("draws no timeline from a single measurement", () => {
    render(<PostAnalyticsSection analytics={summary} />);
    expect(screen.queryByRole("group", { name: "Analytics" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Views/ })).not.toBeInTheDocument();
  });
  it("draws every metric on one timeline and toggles each line by itself", () => {
    const [history] = state.data;
    const [first] = history.snapshots;
    history.snapshots.push({ ...first, id: "s2", likes: 20, snapshot_at: "2026-07-02T10:00:00Z" });
    render(
      <PostAnalyticsSection
        analytics={{
          ...summary,
          metrics: (["likes", "comments", "shares", "views", "reach", "impressions"] as const).map(
            (id) => ({ id, value: first[id] }),
          ),
        }}
      />,
    );
    const toggle = (name: RegExp) => screen.getByRole("button", { name });
    const pressed = () =>
      screen.getAllByRole("button", { pressed: true }).map((button) => button.textContent);
    expect(screen.getAllByRole("group", { name: "Analytics" })).toHaveLength(1);
    expect(pressed()).toHaveLength(6);
    expect(screen.getByText(/Log scale/)).toBeInTheDocument();
    for (const name of [/Views/, /Impressions/, /Reach/]) fireEvent.click(toggle(name));
    expect(pressed()).toHaveLength(3);
    expect(toggle(/Views/)).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(/Log scale/)).not.toBeInTheDocument();
    fireEvent.click(toggle(/Views/));
    expect(pressed()).toHaveLength(4);
  });
  it("reads every metric at the measurement under the cursor", () => {
    const [history] = state.data;
    const [first] = history.snapshots;
    history.snapshots.push({ ...first, id: "s2", likes: 20, snapshot_at: "2026-07-02T10:00:00Z" });
    render(
      <PostAnalyticsSection analytics={{ ...summary, metrics: [{ id: "likes", value: 20 }] }} />,
    );
    const likes = () => screen.getByRole("button", { name: /Likes/ }).querySelector(".sr-only");
    fireEvent.keyDown(screen.getByRole("group", { name: "Analytics" }), { key: "ArrowRight" });
    expect(likes()).toHaveTextContent("12");
    fireEvent.keyDown(screen.getByRole("group", { name: "Analytics" }), { key: "Escape" });
    expect(likes()).toHaveTextContent("20");
  });
  it("holds the timeline open while history loads, without real measurements", () => {
    state.isPending = true;
    const { container } = render(<PostAnalyticsSection analytics={summary} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    const placeholder = container.querySelector("[data-measured-skeleton]");
    expect(placeholder?.querySelector("[skullet-block]")).toBeInTheDocument();
    expect(placeholder).not.toHaveTextContent("12");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("keeps failed history distinct from a measured zero and offers retry", () => {
    state.isError = true;
    render(<PostAnalyticsSection analytics={summary} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Analytics could not be loaded");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(state.refetch).toHaveBeenCalledOnce();
  });
  it("keeps media views available when reach and impressions are untracked", () => {
    render(
      <PostAnalyticsSection analytics={{ ...summary, untracked: ["reach", "impressions"] }} />,
    );
    const exposure = screen.getByRole("table", { name: "Reach & impressions over time" });
    expect(within(exposure).getByRole("cell", { name: "250" })).toBeInTheDocument();
    expect(within(exposure).queryByRole("columnheader", { name: "Reach" })).not.toBeInTheDocument();
    expect(
      within(exposure).queryByRole("columnheader", { name: "Impressions" }),
    ).not.toBeInTheDocument();
  });
});
