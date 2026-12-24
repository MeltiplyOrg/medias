export const performanceReferenceTime = Date.parse("2026-12-21T06:12:02.547Z");

export const workspaceId = "20000000-0000-4000-8000-000000000005";

export const brandProfileIds = [
  "c0000000-0000-4000-8000-000000000001",
  "c0000000-0000-4000-8000-000000000002",
  "c4000000-0000-4000-8000-000000000001",
];

export const queueIds = [
  "5a000000-0000-4000-8000-000000000001",
  "5a000000-0000-4000-8000-000000000002",
  "5a000000-0000-4000-8000-000000000003",
  "5a000000-0000-4000-8000-000000000004",
];

export const postIds = [
  ...Array.from(
    { length: 14 },
    (_, index) =>
      `49000000-0000-4000-8000-0000000000${String(index + 1).padStart(2, "0")}`,
  ),
  ...Array.from(
    { length: 5 },
    (_, index) => `4d000000-0000-4000-8000-00000000000${index + 1}`,
  ),
  ...Array.from(
    { length: 4 },
    (_, index) => `5f000000-0000-4000-8000-00000000000${index + 1}`,
  ),
];

export function postListPaths() {
  const paths = [];
  const limits = [10, 20, 60];
  const offsets = [0, 10, 20, 40, 60, 90];
  for (const limit of limits) {
    for (const offset of offsets) {
      paths.push(`/api/v1/posts?limit=${limit}&offset=${offset}`);
    }
  }
  for (const brandProfileId of brandProfileIds) {
    for (const offset of [0, 20, 60]) {
      paths.push(
        `/api/v1/posts?limit=20&offset=${offset}&brand_profile_id=${brandProfileId}`,
      );
    }
  }
  for (const status of ["active", "draft"]) {
    for (const offset of [0, 20, 60]) {
      paths.push(`/api/v1/posts?limit=20&offset=${offset}&status=${status}`);
    }
  }
  for (const queueId of queueIds) {
    paths.push(`/api/v1/posts?limit=20&offset=0&queue_id=${queueId}`);
  }
  return paths;
}

export function postDetailPaths() {
  return postIds.map((id) => `/api/v1/posts/${id}`);
}

export function queueListPaths() {
  return brandProfileIds.flatMap((brandProfileId) => [
    `/api/v1/queues?brand_profile_id=${brandProfileId}&limit=20`,
    `/api/v1/queues?brand_profile_id=${brandProfileId}&limit=5`,
  ]);
}

export function queueDetailPaths() {
  return queueIds.map((id) => `/api/v1/queues/${id}`);
}

function iso(milliseconds) {
  return new Date(milliseconds).toISOString();
}

export function analyticsWindows(now = Date.now()) {
  const windows = [];
  const day = 24 * 60 * 60 * 1000;
  const hour = 60 * 60 * 1000;
  for (const days of [7, 14, 30, 90]) {
    for (const offsetHours of [0, 1, 5, 11, 23, 47]) {
      const end = now - offsetHours * hour;
      windows.push({ days, end: iso(end), offsetHours, start: iso(end - days * day) });
    }
  }
  return windows;
}

function queryString(parameters) {
  return Object.entries(parameters)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join("&");
}

export function analyticsPathEntries(now = Date.now()) {
  const windows = analyticsWindows(now);
  const entries = { dashboard: [], posts: [], summary: [] };
  windows.forEach((window, index) => {
    const base = { end: window.end, start: window.start };
    const brandProfileId = brandProfileIds[index % brandProfileIds.length];
    const platform = ["instagram", "threads", "tiktok", "youtube", "facebook"][index % 5];
    const key = analyticsKey(window);
    entries.summary.push({
      key,
      path: `/api/v1/analytics?${queryString(index % 3 === 0 ? { ...base, brand_profile_id: brandProfileId } : base)}`,
    });
    entries.dashboard.push({
      key,
      path: `/api/v1/analytics/dashboard?${queryString(index % 4 === 0 ? { ...base, platform } : base)}`,
    });
    entries.posts.push({
      key,
      path: `/api/v1/analytics/posts?${queryString({
        ...base,
        limit: 10 + (index % 3) * 10,
        metric: ["views", "likes", "comments", "shares"][index % 4],
        offset: (index % 4) * 10,
        ...(index % 5 === 0 ? { platform } : {}),
        ...(index % 7 === 0 ? { brand_profile_id: brandProfileId } : {}),
      })}`,
    });
  });
  return entries;
}

function analyticsKey(window) {
  return `analytics-window-${window.days}d-end-offset-${window.offsetHours}h`;
}

export function analyticsPaths(now = Date.now()) {
  const entries = analyticsPathEntries(now);
  return {
    dashboard: entries.dashboard.map((entry) => entry.path),
    posts: entries.posts.map((entry) => entry.path),
    summary: entries.summary.map((entry) => entry.path),
  };
}

export const workspacePaths = [
  "/api/v1/users/me",
  "/api/v1/brand-profiles",
  "/api/v1/platforms",
  "/api/v1/platforms/capabilities",
];

export const staticContractPaths = [
  ...workspacePaths,
  "/api/v1/brand-profiles/c0000000-0000-4000-8000-000000000001",
  "/api/v1/posts?limit=20&offset=0",
  "/api/v1/posts?limit=20&offset=20",
  "/api/v1/posts?limit=60&offset=60",
  "/api/v1/posts?limit=20&offset=0&status=active",
  "/api/v1/posts?limit=20&offset=0&status=draft",
  "/api/v1/posts?limit=20&offset=0&brand_profile_id=c0000000-0000-4000-8000-000000000001",
  "/api/v1/posts?limit=20&offset=0&brand_profile_id=c4000000-0000-4000-8000-000000000001",
  ...postDetailPaths(),
  ...queueListPaths(),
  ...queueDetailPaths(),
];

export const badInputContractPaths = [
  "/api/v1/posts?limit=0",
  "/api/v1/posts/not-a-uuid",
  "/api/v1/analytics?start=not-a-date&end=also-not-a-date",
  "/api/v1/queues?brand_profile_id=not-a-uuid&limit=20",
];
