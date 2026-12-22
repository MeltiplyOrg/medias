import type {
  AnalyticsDashboard,
  AnalyticsFormat,
  AnalyticsMetric,
  AnalyticsPostRow,
  Platform,
} from "@/types";

export interface PreviewAnalytics {
  dashboard: AnalyticsDashboard;
  posts: readonly AnalyticsPostRow[];
  library: readonly {
    id: string;
    brand_profile_id?: string | null;
    attachments?: readonly { asset?: { asset_type?: string } }[];
  }[];
  accounts: readonly { id: string; platform: Platform; brand_profile_id?: string | null }[];
}

const SUMMED = ["posts", "views", "likes", "comments", "shares", "impressions", "reach"] as const;

function formatOf(post: PreviewAnalytics["library"][number] | undefined): AnalyticsFormat {
  const kinds = (post?.attachments ?? []).map((attachment) => attachment.asset?.asset_type);
  if (kinds.includes("video")) return "video";
  return kinds.length > 1 ? "carousel" : kinds.length === 1 ? "image" : "text";
}

function scope(data: PreviewAnalytics, query: URLSearchParams) {
  const start = query.get("start") ?? data.dashboard.range.start;
  const end = query.get("end") ?? data.dashboard.range.end;
  const platform = query.get("platform");
  const account = query.get("account_id");
  const profile = query.get("brand_profile_id");
  const accounts = data.accounts.filter(
    (candidate) =>
      (!platform || candidate.platform === platform) &&
      (!account || candidate.id === account) &&
      (!profile || candidate.brand_profile_id === profile),
  );
  const narrowed = Boolean(platform || account || profile);
  const platforms = new Set(accounts.map((candidate) => candidate.platform));
  const library = new Map(data.library.map((post) => [post.id, post]));
  const format = query.get("format");
  const inRange = data.posts.filter(
    (post) => post.published_at >= start && post.published_at <= end,
  );
  const posts = inRange.filter(
    (post) =>
      (!narrowed || post.platforms.some((candidate) => platforms.has(candidate))) &&
      (!format || formatOf(library.get(post.post_id)) === format),
  );
  const all = inRange.filter(
    (post) => !narrowed || post.platforms.some((candidate) => platforms.has(candidate)),
  );
  const share = (metric: AnalyticsMetric) => {
    const whole = all.reduce((sum, post) => sum + post[metric], 0);
    return !format || whole === 0 ? 1 : posts.reduce((sum, post) => sum + post[metric], 0) / whole;
  };
  const shares = {
    posts: !format || all.length === 0 ? 1 : posts.length / all.length,
    views: share("views"),
    likes: share("likes"),
    comments: share("comments"),
    shares: share("shares"),
    impressions: share("views"),
    reach: share("views"),
  };
  const allows = (candidate: Platform) => !narrowed || platforms.has(candidate);
  const accountIds = new Set(accounts.map((candidate) => candidate.id));
  return { start, end, format, posts, shares, allows, accountIds, narrowed };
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

export function filterDashboard(
  data: PreviewAnalytics,
  query: URLSearchParams,
): AnalyticsDashboard {
  const { dashboard } = data;
  const { start, end, format, posts, shares, allows, accountIds, narrowed } = scope(data, query);
  const [first, last] = [start.slice(0, 10), end.slice(0, 10)];
  const series = dashboard.series
    .filter((row) => allows(row.platform) && row.date >= first && row.date <= last)
    .map((row) => {
      const scaled = { ...row };
      for (const key of SUMMED) scaled[key] = Math.round(row[key] * shares[key]);
      return scaled;
    })
    .filter((row) => row.posts > 0 || row.views > 0);
  const followers = dashboard.followers
    .filter((row) => allows(row.platform) && (!narrowed || accountIds.has(row.account_id)))
    .map((row) => ({
      ...row,
      points: row.points.filter((point) => point.captured_at >= start && point.captured_at <= end),
    }));
  const platforms = dashboard.platforms.flatMap((row) => {
    const rows = series.filter((day) => day.platform === row.platform);
    if (rows.length === 0) return [];
    const totals = { ...row };
    for (const key of SUMMED) totals[key] = rows.reduce((sum, day) => sum + day[key], 0);
    const measured = followers.filter(
      (account) => account.platform === row.platform && account.points.length > 0,
    );
    totals.followers = measured.length
      ? measured.reduce((sum, account) => sum + (account.points.at(-1)?.followers ?? 0), 0)
      : null;
    totals.follower_gain = measured.length
      ? measured.reduce(
          (sum, account) =>
            sum + (account.points.at(-1)?.followers ?? 0) - (account.points[0]?.followers ?? 0),
          0,
        )
      : null;
    totals.engagement_rate =
      totals.views > 0 ? (totals.likes + totals.comments + totals.shares) / totals.views : null;
    return [totals];
  });
  const byPlatform = platforms.map((row) => ({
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
  }));
  const total = (key: (typeof SUMMED)[number]) => platforms.reduce((sum, row) => sum + row[key], 0);
  return {
    ...dashboard,
    range: { start, end },
    series,
    followers,
    platforms,
    best_times: bestTimes(posts),
    formats: dashboard.formats.filter((row) => !format || row.format === format),
    cohort: {
      ...dashboard.cohort,
      range: { start, end },
      by_platform: byPlatform,
      totals: {
        ...dashboard.cohort.totals,
        post_count: total("posts"),
        views: total("views"),
        likes: total("likes"),
        comments: total("comments"),
        shares: total("shares"),
        impressions: total("impressions"),
        reach: total("reach"),
      },
    },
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
  const posts = scope(data, query).posts.toSorted((left, right) => right[metric] - left[metric]);
  return {
    posts: posts.slice(offset, offset + limit),
    has_more: offset + limit < posts.length,
    limit,
    offset,
  };
}
