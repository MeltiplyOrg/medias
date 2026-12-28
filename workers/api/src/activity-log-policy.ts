import { isPlatform } from "@medias/domain";
import {
  type ActivityLogInput,
  type ActivityLogPlatform,
  type ActivityLogSource,
} from "@medias/observability";
import { PROVIDER_MEDIA_ROUTE_PREFIX } from "@medias/storage";

import type { ApiActivityLogIds } from "./activity-log-types";

const mutationMethods: ReadonlySet<string> = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const uuidValuePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const apiActionOverrides = new Map<string, string>([
  ["DELETE /api/v1/api-keys/:keyId", "api_keys.revoke"],
  ["DELETE /api/v1/asset-upload-sessions/:sessionId", "assets.upload_abort"],
  ["DELETE /api/v1/assets/:assetId", "assets.delete"],
  ["DELETE /api/v1/brand-profiles/:profileId", "brand_profiles.delete"],
  ["DELETE /api/v1/distributions/:distributionId", "distributions.cancel"],
  ["DELETE /api/v1/platforms/:accountId", "platforms.disconnect"],
  ["DELETE /api/v1/posts/:postId", "posts.delete"],
  ["GET /api/v1/analytics", "analytics.summary"],
  ["GET /api/v1/analytics/:distributionId", "analytics.distribution"],
  ["GET /api/v1/analytics/dashboard", "analytics.dashboard"],
  ["GET /api/v1/analytics/posts", "analytics.posts"],
  ["GET /api/v1/api-keys", "api_keys.list"],
  ["GET /api/v1/asset-upload-sessions/:sessionId", "assets.upload_get"],
  ["GET /api/v1/assets/:assetId", "assets.get"],
  ["GET /api/v1/brand-profiles", "brand_profiles.list"],
  ["GET /api/v1/brand-profiles/:profileId", "brand_profiles.get"],
  ["GET /api/v1/distributions", "distributions.list"],
  ["GET /api/v1/distributions/:distributionId", "distributions.get"],
  ["GET /api/v1/health", "health"],
  ["GET /api/v1/inbox", "inbox.list"],
  ["GET /api/v1/platforms", "platforms.list"],
  ["GET /api/v1/platforms/capabilities", "platforms.capabilities"],
  ["GET /api/v1/posts", "posts.list"],
  ["GET /api/v1/posts/:postId", "posts.get"],
  ["GET /api/v1/ready", "ready"],
  ["GET /api/v1/users/me", "users.me"],
  ["PATCH /api/v1/brand-profiles/:profileId", "brand_profiles.update"],
  ["PATCH /api/v1/distributions/:distributionId", "distributions.update"],
  ["PATCH /api/v1/posts/:postId", "posts.update"],
  ["POST /api/v1/api-keys", "api_keys.create"],
  ["POST /api/v1/asset-upload-sessions", "assets.upload_create"],
  ["POST /api/v1/asset-upload-sessions/:sessionId/complete", "assets.upload_complete"],
  ["POST /api/v1/asset-upload-sessions/:sessionId/parts", "assets.upload_part_urls"],
  ["POST /api/v1/brand-profiles", "brand_profiles.create"],
  ["POST /api/v1/brand-profiles/:profileId/restore", "brand_profiles.restore"],
  ["POST /api/v1/distributions/:distributionId/retry", "distributions.retry"],
  ["POST /api/v1/inbox/:commentId/reply", "inbox.reply"],
  ["POST /api/v1/platforms/:platform/connect", "platforms.connect"],
  ["POST /api/v1/posts", "posts.create"],
  ["POST /api/v1/posts/:postId/schedule", "posts.schedule"],
]);

export function randomSpanId(): string {
  return crypto.randomUUID().replaceAll("-", "").slice(0, 16);
}

export function toActivityPlatform(value: string | null | undefined): ActivityLogPlatform | null {
  return value && isPlatform(value) ? value : null;
}

function isUuidValue(value: string | null | undefined): value is string {
  return typeof value === "string" && uuidValuePattern.test(value);
}

export function validOptionalUuid(value: string | null | undefined): string | undefined {
  return isUuidValue(value) ? value : undefined;
}

export function validHttpMethod(value: string): ActivityLogInput["httpMethod"] {
  switch (value) {
    case "GET":
      return "GET";
    case "HEAD":
      return "HEAD";
    case "POST":
      return "POST";
    case "PUT":
      return "PUT";
    case "PATCH":
      return "PATCH";
    case "DELETE":
      return "DELETE";
    case "OPTIONS":
      return "OPTIONS";
    default:
      return null;
  }
}

export function apiActionName(method: string, route: string): string {
  const normalizedMethod = method.toUpperCase();
  const override = apiActionOverrides.get(`${normalizedMethod} ${route}`);
  if (override !== undefined) return override;
  const rawSegments = route
    .replace(/^\/api\/v1\/?/, "")
    .split("/")
    .filter(Boolean);
  const hasParameter = rawSegments.some((segment) => segment.startsWith(":"));
  const segments = rawSegments
    .filter((segment) => !segment.startsWith(":"))
    .map((segment) => segment.replaceAll("-", "_"));
  const resource = segments[0] ?? "api";
  const suffix = segments.slice(1);
  if (suffix.length > 0) return `${resource}.${suffix.join("_")}`;
  switch (normalizedMethod) {
    case "GET":
    case "HEAD":
      return hasParameter ? `${resource}.get` : `${resource}.list`;
    case "POST":
      return `${resource}.create`;
    case "PUT":
    case "PATCH":
      return `${resource}.update`;
    case "DELETE":
      return `${resource}.delete`;
    default:
      return `${resource}.${normalizedMethod.toLowerCase()}`;
  }
}

export function shouldRecordApiRequest(input: {
  readonly durationMs: number;
  readonly method: string;
  readonly path: string;
  readonly source: ActivityLogSource;
  readonly status: number;
}): boolean {
  const method = input.method.toUpperCase();
  if (method === "OPTIONS") return false;
  const path = input.path;
  if (
    path === "/api/v1/health" ||
    path.startsWith("/api/v1/health/") ||
    path === "/api/v1/ready" ||
    path.startsWith("/api/v1/ready/")
  ) {
    return false;
  }
  if (
    input.path === PROVIDER_MEDIA_ROUTE_PREFIX.slice(0, -1) ||
    input.path.startsWith(PROVIDER_MEDIA_ROUTE_PREFIX)
  ) {
    return false;
  }
  if (input.path.startsWith("/api/v1/logs")) return false;
  if (input.source === "api_key") return true;
  if (mutationMethods.has(method)) return true;
  if (input.status >= 400) return true;
  return method === "GET" && input.durationMs >= 500;
}

function ipv6GroupValue(group: string): string | null {
  if (!/^[\da-f]{1,4}$/i.test(group)) return null;
  return Number.parseInt(group, 16).toString(16);
}

function expandIpv6(value: string): string[] | null {
  if (!/^[\da-f:]+$/i.test(value)) return null;
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const [leftPart = "", rightPart] = halves;
  const leftRaw = leftPart === "" ? [] : leftPart.split(":");
  const rightRaw =
    halves.length === 2 && rightPart !== undefined && rightPart !== "" ? rightPart.split(":") : [];
  const left: string[] = [];
  const right: string[] = [];
  for (const group of leftRaw) {
    const normalized = ipv6GroupValue(group);
    if (normalized === null) return null;
    left.push(normalized);
  }
  for (const group of rightRaw) {
    const normalized = ipv6GroupValue(group);
    if (normalized === null) return null;
    right.push(normalized);
  }
  if (halves.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array<string>(missing).fill("0"), ...right];
}

export function maskClientIp(raw: string | null | undefined): string | null {
  const value = raw?.split(",")[0]?.trim();
  if (!value || value.length > 64) return null;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value);
  if (ipv4) {
    const octets = [ipv4[1], ipv4[2], ipv4[3]].map((part) => Number(part));
    if (octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
    return `${octets[0]}.${octets[1]}.${octets[2]}.0`;
  }
  if (value.includes(":")) {
    const groups = expandIpv6(value);
    if (groups) return `${groups.slice(0, 3).join(":")}::`;
  }
  return null;
}

export function mergeValidIds(
  base: ApiActivityLogIds,
  patch: { readonly [K in keyof ApiActivityLogIds]?: ApiActivityLogIds[K] | null },
): ApiActivityLogIds {
  const assetId = validOptionalUuid(patch.assetId);
  const brandProfileId = validOptionalUuid(patch.brandProfileId);
  const distributionId = validOptionalUuid(patch.distributionId);
  const platformAccountId = validOptionalUuid(patch.platformAccountId);
  const postId = validOptionalUuid(patch.postId);
  const platform = toActivityPlatform(patch.platform ?? null);
  return {
    ...base,
    ...(assetId ? { assetId } : {}),
    ...(brandProfileId ? { brandProfileId } : {}),
    ...(distributionId ? { distributionId } : {}),
    ...(platformAccountId ? { platformAccountId } : {}),
    ...(postId ? { postId } : {}),
    ...(platform ? { platform } : {}),
  };
}
