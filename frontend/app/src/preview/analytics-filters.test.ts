import { describe, expect, it } from "vite-plus/test";
import { filterDashboard, filterPosts, type PreviewAnalytics } from "./analytics-filters";

const day = (date: string, platform: "instagram" | "tiktok", views: number) => ({
  date,
  platform,
  posts: 1,
  views,
  likes: views / 10,
  comments: 0,
  shares: 0,
  impressions: 0,
  reach: 0,
  last_synced_at: null,
});

const post = (id: string, platform: "instagram" | "tiktok", date: string, likes: number) => ({
  post_id: id,
  title: id,
  excerpt: "",
  platforms: [platform],
  published_at: `${date}T10:00:00Z`,
  views: likes * 10,
  likes,
  comments: 0,
  shares: 0,
  destination_count: 1,
  synced_destination_count: 1,
  unsupported_platforms: [],
  last_synced_at: null,
});

const row = (platform: "instagram" | "tiktok") => ({
  ...day("2026-10-01", platform, 0),
  engagement_rate: null,
  followers: null,
  follower_gain: null,
  saves: null,
  clicks: null,
});

const data: PreviewAnalytics = {
  dashboard: {
    range: { start: "2026-10-01T00:00:00Z", end: "2026-10-30T00:00:00Z" },
    series: [day("2026-10-02", "instagram", 100), day("2026-10-28", "tiktok", 300)],
    platforms: [row("instagram"), row("tiktok")],
    best_times: [],
    formats: [],
    followers: [],
    accumulation: [],
    unavailable_metrics: [],
    cohort: {
      by_platform: [],
      last_synced_at: null,
      partial: false,
      range: { start: "2026-10-01T00:00:00Z", end: "2026-10-30T00:00:00Z" },
      totals: {
        views: 400,
        likes: 40,
        comments: 0,
        shares: 0,
        post_count: 2,
        impressions: 0,
        reach: 0,
        watch_time_sec: 0,
      },
      unsupported_platforms: [],
    },
  },
  posts: [post("older", "instagram", "2026-10-02", 10), post("newer", "tiktok", "2026-10-28", 30)],
  library: [{ id: "older", attachments: [{ asset: { asset_type: "video" } }] }],
  accounts: [
    { id: "a", platform: "instagram" },
    { id: "b", platform: "tiktok" },
  ],
};

describe("preview analytics filters", () => {
  it.each([
    ["platform=tiktok", 300],
    ["account_id=a", 100],
    ["start=2026-10-20T00:00:00Z&end=2026-10-30T00:00:00Z", 300],
    ["format=video", 100],
    ["", 400],
  ])("narrows the dashboard totals for %s", (search, views) => {
    expect(filterDashboard(data, new URLSearchParams(search)).cohort.totals.views).toBe(views);
  });

  it("ranks and filters Posts", () => {
    expect(filterPosts(data, new URLSearchParams("metric=likes")).posts[0]?.post_id).toBe("newer");
    expect(
      filterPosts(data, new URLSearchParams("platform=instagram")).posts.map(
        (item) => item.post_id,
      ),
    ).toEqual(["older"]);
  });

  it("splits a shared-platform workspace by the channels each Brand Profile owns", () => {
    const channel = (id: string, account: string, likes: number) => ({
      distribution: { id, platform: "instagram" as const, platform_account_id: account },
      analytics: { distribution_id: id, analytics: { views: likes * 10, likes } },
    });
    const owned = [channel("one", "a", 30), channel("two", "c", 10)];
    const shared: PreviewAnalytics = {
      ...data,
      posts: [post("both", "instagram", "2026-10-02", 40)],
      library: [
        {
          id: "both",
          distributions: owned.map((entry) => entry.distribution),
          distribution_analytics: owned.map((entry) => entry.analytics),
        },
      ],
      accounts: [
        { id: "a", platform: "instagram", brand_profile_id: "brand" },
        { id: "c", platform: "instagram", brand_profile_id: "labs" },
      ],
    };
    const likes = (profile: string) =>
      filterPosts(shared, new URLSearchParams(`brand_profile_id=${profile}`)).posts.map(
        (row) => row.likes,
      );
    const views = (profile: string) =>
      filterDashboard(shared, new URLSearchParams(`brand_profile_id=${profile}`)).cohort.totals
        .views;

    expect(likes("brand")).toEqual([30]);
    expect(likes("labs")).toEqual([10]);
    expect([views("brand"), views("labs")]).toEqual([75, 25]);

    const unseen = {
      ...shared,
      posts: [...shared.posts, post("fresh", "instagram", "2026-10-28", 0)],
    };
    const perDay = ["brand", "labs"].map(
      (profile) =>
        filterDashboard(
          {
            ...unseen,
            dashboard: {
              ...unseen.dashboard,
              series: [day("2026-10-28", "instagram", 100)],
            },
          },
          new URLSearchParams(`brand_profile_id=${profile}`),
        ).cohort.totals.views,
    );
    expect(perDay).toEqual([75, 25]);
  });
});
