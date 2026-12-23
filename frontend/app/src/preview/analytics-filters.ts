import { Schema } from "effect";
import { previewObjectSchema } from "./contract-types";
import { followerGain, followerHistory } from "./analytics-followers";
import type {
  AnalyticsDashboard,
  AnalyticsFormat,
  AnalyticsMetric,
  AnalyticsPostRow,
  Platform,
} from "@/types";

type Counter = "views" | "likes" | "comments" | "shares";
type Counters = Record<Counter, number>;

export interface PreviewAnalytics {
  dashboard: AnalyticsDashboard;
  posts: readonly AnalyticsPostRow[];
  library: readonly {
    id: string;
    attachments?: readonly { asset?: { asset_type?: string } }[];
    distributions?: readonly { id: string; platform: Platform; platform_account_id: string }[];
    distribution_analytics?: readonly {
      distribution_id: string;
      analytics: Partial<Record<Counter, number | null>>;
    }[];
  }[];
  accounts: readonly { id: string; platform: Platform; brand_profile_id?: string | null }[];
}

function holds<Shape>(...keys: (keyof Shape & string)[]) {
  return Schema.declare<Shape>(
    (value): value is Shape =>
      Schema.is(previewObjectSchema)(value) && keys.every((key) => key in value),
  );
}

const analyticsFixtures = Schema.Struct({
  dashboard: holds<AnalyticsDashboard>("range", "series", "followers", "platforms", "cohort"),
  posts: Schema.Struct({
    posts: Schema.Array(holds<AnalyticsPostRow>("post_id", "published_at")),
  }),
  library: Schema.Struct({ posts: Schema.Array(holds<PreviewAnalytics["library"][number]>("id")) }),
  accounts: Schema.Struct({
    accounts: Schema.Array(holds<PreviewAnalytics["accounts"][number]>("id", "platform")),
  }),
});

export function previewAnalytics(
  read: (operationId: string) => Schema.MutableJson | undefined,
): PreviewAnalytics {
  const fixtures = Schema.decodeUnknownSync(analyticsFixtures)({
    dashboard: read("getAnalyticsDashboard"),
    posts: read("getAnalyticsPosts"),
    library: read("listPosts"),
    accounts: read("listPlatformAccounts"),
  });
  return {
    dashboard: fixtures.dashboard,
    posts: fixtures.posts.posts,
    library: fixtures.library.posts,
    accounts: fixtures.accounts.accounts,
  };
}

const SUMMED = ["posts", "views", "likes", "comments", "shares", "impressions", "reach"] as const;
const COUNTERS = ["views", "likes", "comments", "shares"] as const;

type LibraryPost = PreviewAnalytics["library"][number];
type Totals = Counters & { posts: number };

interface Channel extends Counters {
  platform: Platform;
  accountId: string | null;
}

function formatOf(post: LibraryPost | undefined): AnalyticsFormat {
  const kinds = (post?.attachments ?? []).map((attachment) => attachment.asset?.asset_type);
  if (kinds.length > 1) return "carousel";
  if (kinds.length === 0) return "text";
  return kinds[0] === "video" ? "video" : "image";
}

function channelsOf(post: AnalyticsPostRow, entry: LibraryPost | undefined): Channel[] {
  const measured = new Map(
    (entry?.distribution_analytics ?? []).map((row) => [row.distribution_id, row.analytics]),
  );
  const distributions = entry?.distributions ?? [];
  if (distributions.length > 0)
    return distributions.map((row) => {
      const reading = (counter: Counter) =>
        measured.size > 0
          ? (measured.get(row.id)?.[counter] ?? 0)
          : post[counter] / distributions.length;
      return {
        platform: row.platform,
        accountId: row.platform_account_id,
        views: reading("views"),
        likes: reading("likes"),
        comments: reading("comments"),
        shares: reading("shares"),
      };
    });
  const split = post.platforms.length || 1;
  return post.platforms.map((platform) => ({
    platform,
    accountId: null,
    views: post.views / split,
    likes: post.likes / split,
    comments: post.comments / split,
    shares: post.shares / split,
  }));
}

function add(totals: Map<string, Totals>, key: string, channel: Channel) {
  const current = totals.get(key) ?? { posts: 0, views: 0, likes: 0, comments: 0, shares: 0 };
  current.posts += 1;
  for (const counter of COUNTERS) current[counter] += channel[counter];
  totals.set(key, current);
}

function sum(posts: readonly AnalyticsPostRow[], counter: Counter): number {
  return posts.reduce((total, post) => total + post[counter], 0);
}

function engagement(post: AnalyticsPostRow): number {
  return post.likes + post.comments + post.shares;
}

function scope(data: PreviewAnalytics, query: URLSearchParams) {
  const start = query.get("start") ?? data.dashboard.range.start;
  const end = query.get("end") ?? data.dashboard.range.end;
  const platform = query.get("platform");
  const account = query.get("account_id");
  const profile = query.get("brand_profile_id");
  const format = query.get("format");
  const accounts = data.accounts.filter(
    (candidate) =>
      (!platform || candidate.platform === platform) &&
      (!account || candidate.id === account) &&
      (!profile || candidate.brand_profile_id === profile),
  );
  const narrowed = Boolean(platform || account || profile);
  const platforms = new Set(accounts.map((candidate) => candidate.platform));
  const accountIds = new Set(accounts.map((candidate) => candidate.id));
  const allows = (candidate: Platform) => !narrowed || platforms.has(candidate);
  const library = new Map(data.library.map((post) => [post.id, post]));
  const whole = new Map<string, Totals>();
  const kept = new Map<string, Totals>();
  const all = data.posts.filter((post) => post.published_at >= start && post.published_at <= end);
  const posts = all.flatMap((post) => {
    const entry = library.get(post.post_id);
    const channels = channelsOf(post, entry);
    const matched = channels.filter(
      (channel) =>
        (!format || formatOf(entry) === format) &&
        (channel.accountId === null
          ? allows(channel.platform)
          : !narrowed || accountIds.has(channel.accountId)),
    );
    const day = post.published_at.slice(0, 10);
    for (const channel of channels) {
      add(whole, channel.platform, channel);
      add(whole, `${day}|${channel.platform}`, channel);
    }
    for (const channel of matched) {
      add(kept, channel.platform, channel);
      add(kept, `${day}|${channel.platform}`, channel);
    }
    if (matched.length === 0) return [];
    if (matched.length === channels.length) return [post];
    const total = (counter: Counter) =>
      Math.round(matched.reduce((value, channel) => value + channel[counter], 0));
    return [
      {
        ...post,
        platforms: [...new Set(matched.map((channel) => channel.platform))],
        views: total("views"),
        likes: total("likes"),
        comments: total("comments"),
        shares: total("shares"),
        destination_count: matched.length,
        synced_destination_count: matched.length,
      },
    ];
  });
  const share = (date: string, candidate: Platform, key: (typeof SUMMED)[number]) => {
    if (!narrowed && !format) return 1;
    const metric = key === "impressions" || key === "reach" ? "views" : key;
    const daily = `${date.slice(0, 10)}|${candidate}`;
    const bucket = metric === "posts" && whole.get(daily)?.posts ? daily : candidate;
    const denominator = whole.get(bucket)?.[metric] ?? 0;
    return denominator === 0 ? 1 : (kept.get(bucket)?.[metric] ?? 0) / denominator;
  };
  return { start, end, format, all, posts, share, allows, accountIds, narrowed, library };
}

function formatRows(
  posts: readonly AnalyticsPostRow[],
  library: ReadonlyMap<string, LibraryPost>,
): AnalyticsDashboard["formats"] {
  const groups = new Map<AnalyticsFormat, AnalyticsPostRow[]>();
  for (const post of posts) {
    const format = formatOf(library.get(post.post_id));
    groups.set(format, [...(groups.get(format) ?? []), post]);
  }
  return [...groups].map(([format, rows]) => {
    const total = rows.reduce((value, post) => value + engagement(post), 0);
    const destinations = rows.reduce((value, post) => value + post.destination_count, 0);
    return {
      format,
      posts: destinations,
      views: sum(rows, "views"),
      likes: sum(rows, "likes"),
      comments: sum(rows, "comments"),
      shares: sum(rows, "shares"),
      engagement: total,
      avg_views: sum(rows, "views") / destinations,
      avg_engagement: total / destinations,
      last_synced_at: rows[0]?.last_synced_at ?? null,
    };
  });
}

function accumulationRows(
  rows: AnalyticsDashboard["accumulation"],
  posts: readonly AnalyticsPostRow[],
  all: readonly AnalyticsPostRow[],
): AnalyticsDashboard["accumulation"] {
  const average = (set: readonly AnalyticsPostRow[]) =>
    set.reduce((value, post) => value + engagement(post), 0) / (set.length || 1);
  const whole = average(all);
  if (posts.length === 0 || whole === 0) return [];
  const level = average(posts) / whole;
  return rows.map((row) => ({
    ...row,
    avg_engagement: row.avg_engagement * level,
    observations: Math.max(1, Math.round((row.observations * posts.length) / all.length)),
  }));
}

function bestTimes(posts: readonly AnalyticsPostRow[]): AnalyticsDashboard["best_times"] {
  const slots = new Map<string, AnalyticsPostRow[]>();
  for (const post of posts) {
    const at = new Date(post.published_at);
    const key = `${at.getUTCDay()}:${at.getUTCHours()}`;
    slots.set(key, [...(slots.get(key) ?? []), post]);
  }
  return [...slots].map(([key, rows]) => {
    const [day, hour] = key.split(":").map(Number);
    const average = (value: (post: AnalyticsPostRow) => number) =>
      Math.round(rows.reduce((sum, post) => sum + value(post), 0) / rows.length);
    return {
      day_of_week: day ?? 0,
      hour: hour ?? 0,
      posts: rows.length,
      avg_views: average((post) => post.views),
      avg_likes: average((post) => post.likes),
      avg_comments: average((post) => post.comments),
      avg_shares: average((post) => post.shares),
      avg_engagement: average((post) => post.likes + post.comments + post.shares),
    };
  });
}

function platformTotals(
  rows: AnalyticsDashboard["platforms"],
  series: AnalyticsDashboard["series"],
  followers: AnalyticsDashboard["followers"],
  start: string,
): AnalyticsDashboard["platforms"] {
  return rows.flatMap((row) => {
    const days = series.filter((day) => day.platform === row.platform);
    if (days.length === 0) return [];
    const totals = { ...row };
    for (const key of SUMMED) totals[key] = days.reduce((sum, day) => sum + day[key], 0);
    const measured = followers.filter(
      (account) => account.platform === row.platform && account.points.length > 0,
    );
    totals.followers = measured.length
      ? measured.reduce((sum, account) => sum + (account.points.at(-1)?.followers ?? 0), 0)
      : null;
    totals.follower_gain = measured.length
      ? measured.reduce((sum, account) => sum + followerGain(account.points, start), 0)
      : null;
    totals.engagement_rate =
      totals.views > 0 ? (totals.likes + totals.comments + totals.shares) / totals.views : null;
    return [totals];
  });
}

function cohortOf(
  cohort: AnalyticsDashboard["cohort"],
  range: { start: string; end: string },
  platforms: AnalyticsDashboard["platforms"],
): AnalyticsDashboard["cohort"] {
  const total = (key: (typeof SUMMED)[number]) => platforms.reduce((sum, row) => sum + row[key], 0);
  return {
    ...cohort,
    range,
    by_platform: platforms.map((row) => ({
      platform: row.platform,
      post_count: row.posts,
      views: row.views,
      likes: row.likes,
      comments: row.comments,
      shares: row.shares,
      impressions: row.impressions,
      reach: row.reach,
      watch_time_sec: 0,
      last_synced_at: row.last_synced_at,
    })),
    totals: {
      ...cohort.totals,
      post_count: total("posts"),
      views: total("views"),
      likes: total("likes"),
      comments: total("comments"),
      shares: total("shares"),
      impressions: total("impressions"),
      reach: total("reach"),
      watch_time_sec: 0,
    },
  };
}

export function filterDashboard(
  data: PreviewAnalytics,
  query: URLSearchParams,
): AnalyticsDashboard {
  const { dashboard } = data;
  const { start, end, format, all, posts, share, allows, accountIds, narrowed, library } = scope(
    data,
    query,
  );
  const [first, last] = [start.slice(0, 10), end.slice(0, 10)];
  const series = dashboard.series
    .filter((row) => allows(row.platform) && row.date >= first && row.date <= last)
    .map((row) => {
      const scaled = { ...row };
      for (const key of SUMMED)
        scaled[key] = Math.round(row[key] * share(row.date, row.platform, key));
      return scaled;
    })
    .filter((row) => row.posts > 0 || row.views > 0);
  const followers = dashboard.followers
    .filter((row) => allows(row.platform) && (!narrowed || accountIds.has(row.account_id)))
    .map((row) => ({ ...row, points: followerHistory(row.points, start, end) }));
  const platforms = platformTotals(dashboard.platforms, series, followers, start);
  const filtered = narrowed || Boolean(format) || all.length !== data.posts.length;
  return {
    ...dashboard,
    range: { start, end },
    series,
    followers,
    platforms,
    best_times: bestTimes(posts),
    formats: filtered ? formatRows(posts, library) : dashboard.formats,
    accumulation: filtered
      ? accumulationRows(dashboard.accumulation, posts, all)
      : dashboard.accumulation,
    cohort: cohortOf(dashboard.cohort, { start, end }, platforms),
  };
}

export function filterPosts(data: PreviewAnalytics, query: URLSearchParams) {
  const requested = query.get("metric");
  const metric: AnalyticsMetric =
    requested === "likes" || requested === "comments" || requested === "shares"
      ? requested
      : "views";
  const limit = Number(query.get("limit")) || 10;
  const offset = Number(query.get("offset")) || 0;
  const posts = scope(data, query).posts.toSorted(
    (left, right) =>
      right[metric] - left[metric] ||
      right.published_at.localeCompare(left.published_at) ||
      left.post_id.localeCompare(right.post_id),
  );
  return {
    posts: posts.slice(offset, offset + limit),
    has_more: offset + limit < posts.length,
    limit,
    offset,
  };
}
