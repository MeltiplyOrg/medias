import type { ActivityLogEntry } from "@/types";
import {
  FIXTURE_ACTOR,
  FIXTURE_BRANDS,
  FIXTURE_CHANNELS,
  fixtureEntry,
  fixtureEntryId,
  MINUTE,
} from "./logs-fixture-support";

const FILLER_TEMPLATES = [
  {
    category: "api_request",
    action: "posts.list",
    service: "api",
    http_method: "GET",
    http_status: 200,
    route: "/api/v1/posts",
    summary: "Listed posts in the workspace",
    duration: 41,
    channel: FIXTURE_CHANNELS.instagram,
  },
  {
    category: "publishing",
    action: "provider.publish",
    service: "provider",
    summary: "Published a Threads post",
    duration: 760,
    channel: FIXTURE_CHANNELS.threads,
  },
  {
    category: "media",
    action: "asset.inspect",
    service: "api",
    summary: "Accepted a JPEG image for publishing",
    duration: 96,
    channel: null,
  },
  {
    category: "analytics",
    action: "analytics.sync_completed",
    service: "automation",
    summary: "Synced analytics snapshots",
    duration: 1_240,
    channel: FIXTURE_CHANNELS.facebook,
  },
  {
    category: "notification",
    action: "notification.webhook_delivered",
    service: "workflow",
    summary: "Delivered a publishing webhook",
    duration: 132,
    channel: null,
  },
  {
    category: "api_request",
    action: "workspaces.get",
    service: "api",
    http_method: "GET",
    http_status: 200,
    route: "/api/v1/workspaces",
    summary: "Loaded workspace summary",
    duration: 27,
    channel: null,
  },
] as const;

const FILLER_OFFSETS_MINUTES = [
  25, 38, 72, 99, 135, 185, 280, 310, 395, 470, 560, 675, 785, 960, 1_200, 1_680, 2_040, 2_460,
  3_120, 4_020, 4_920, 5_880, 7_080, 8_400, 9_900,
];

export function createFillerEntries(now: number): ActivityLogEntry[] {
  return FILLER_OFFSETS_MINUTES.map((minutes, index) => {
    const template = FILLER_TEMPLATES[index % FILLER_TEMPLATES.length] ?? FILLER_TEMPLATES[0];
    const failed = index % 11 === 7;
    const httpMethod = "http_method" in template ? template.http_method : null;
    return fixtureEntry(
      fixtureEntryId(30 + index),
      now - minutes * MINUTE,
      template.category,
      template.action,
      {
        trace_id: `f${index.toString(16).padStart(3, "0")}9a7b5c3d1e2f4a6b8c0d2e4f6a8b0c`,
        status: failed ? "failed" : "succeeded",
        source: template.category === "api_request" ? "web" : "automation",
        service: template.service,
        http_method: httpMethod,
        http_status: "http_status" in template ? template.http_status : failed ? 503 : null,
        route: "route" in template ? template.route : null,
        brand_profile: index % 3 === 0 ? FIXTURE_BRANDS.nights : FIXTURE_BRANDS.alpha,
        channel: template.channel,
        actor: httpMethod ? FIXTURE_ACTOR : null,
        duration_ms: template.duration + ((index * 17) % 90),
        error_code: failed ? "dependency_unavailable" : null,
        error_message: failed ? "A required dependency was temporarily unavailable." : null,
        retryable: failed ? true : null,
        summary: failed ? `${template.summary} failed` : template.summary,
        details: failed ? { retryable: true, attempt: 1 } : { synthetic: true, batch: index },
      },
    );
  });
}
