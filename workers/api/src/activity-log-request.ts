import {
  isSensitiveDiagnosticKey,
  type ActivityLogDetailValue,
  type ActivityLogDetails,
} from "@medias/observability";
import type { Context } from "hono";

import type { ApiActivityLogIds, ActivityLogRequestState } from "./activity-log-types";
import { maskClientIp, toActivityPlatform, validOptionalUuid } from "./activity-log-policy";
import type { ApiWorkerEnvironment } from "./bindings";
import { matchRouteParams } from "./contract/request";

const safeFilterKeys: ReadonlySet<string> = new Set([
  "action",
  "asset_type",
  "brand_profile_id",
  "distribution_id",
  "end",
  "environment",
  "limit",
  "offset",
  "platform",
  "post_id",
  "queue_id",
  "reply_status",
  "start",
  "status",
  "target_type",
  "unreplied",
]);

interface QueryDetails {
  readonly queryFilters?: ActivityLogDetails;
  readonly queryKeys?: readonly string[];
}

function queryDetails(url: string): QueryDetails {
  const params = new URL(url).searchParams;
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const rawKey of params.keys()) {
    if (seen.has(rawKey) || isSensitiveDiagnosticKey(rawKey)) continue;
    seen.add(rawKey);
    const key = rawKey.replaceAll(/[\u0000-\u001f\u007f]/g, "").slice(0, 64);
    if (key.length > 0) keys.push(key);
  }
  keys.sort();
  const filters: { [key: string]: ActivityLogDetailValue } = {};
  for (const key of keys) {
    if (!safeFilterKeys.has(key)) continue;
    const value = params.get(key);
    if (value === null) continue;
    filters[key] = value.slice(0, 128);
  }
  const filterCount = Object.keys(filters).length;
  return {
    ...(keys.length === 0 ? {} : { queryKeys: keys.slice(0, 32) }),
    ...(filterCount === 0 ? {} : { queryFilters: filters }),
  };
}

export function requestDetails(c: Context<ApiWorkerEnvironment>): ActivityLogDetails {
  const details: { [key: string]: ActivityLogDetailValue } = {};
  const { queryFilters, queryKeys } = queryDetails(c.req.url);
  if (queryKeys) details.query_keys = queryKeys;
  if (queryFilters) details.query_filters = queryFilters;
  const userAgent = c.req.header("User-Agent")?.trim();
  if (userAgent) details.user_agent = userAgent.slice(0, 256);
  const clientIp = maskClientIp(
    c.req.header("CF-Connecting-IP") ?? c.req.header("X-Forwarded-For"),
  );
  if (clientIp) details.client_ip = clientIp;
  return details;
}

function routeParamIds(c: Context<ApiWorkerEnvironment>, route: string): ApiActivityLogIds {
  const params = matchRouteParams(route, c.req.path);
  const readParam = (...names: readonly string[]) => {
    for (const name of names) {
      const value = params.get(name);
      if (value !== undefined) return value;
    }
    return undefined;
  };
  const brandProfileId = validOptionalUuid(
    readParam("brandProfileId", "brand_profile_id", "profileId", "profile_id"),
  );
  const platformAccountId = validOptionalUuid(
    readParam("platformAccountId", "platform_account_id", "accountId", "account_id"),
  );
  const platform = toActivityPlatform(readParam("platform") ?? null);
  const postId = validOptionalUuid(readParam("postId", "post_id"));
  const distributionId = validOptionalUuid(readParam("distributionId", "distribution_id"));
  const assetId = validOptionalUuid(readParam("assetId", "asset_id"));
  return {
    ...(brandProfileId ? { brandProfileId } : {}),
    ...(platformAccountId ? { platformAccountId } : {}),
    ...(platform ? { platform } : {}),
    ...(postId ? { postId } : {}),
    ...(distributionId ? { distributionId } : {}),
    ...(assetId ? { assetId } : {}),
  };
}

export function deletedTargetDetails(
  method: string,
  route: string,
  ids: ApiActivityLogIds,
): ActivityLogDetails | undefined {
  if (method !== "DELETE") return undefined;
  if (route === "/api/v1/brand-profiles/:profileId" && ids.brandProfileId) {
    return { target_brand_profile_id: ids.brandProfileId };
  }
  if (route === "/api/v1/platforms/:accountId" && ids.platformAccountId) {
    return {
      target_platform_account_id: ids.platformAccountId,
      ...(ids.platform ? { target_platform: ids.platform } : {}),
      ...(ids.brandProfileId ? { target_brand_profile_id: ids.brandProfileId } : {}),
    };
  }
  return undefined;
}

export function resolveIds(
  c: Context<ApiWorkerEnvironment>,
  state: ActivityLogRequestState,
  status: number,
  route = "",
): ApiActivityLogIds {
  const bag = state.ids;
  if (status >= 400) return bag;
  const params = routeParamIds(c, route);
  const headerBrandProfile = validOptionalUuid(c.req.header("X-Brand-Profile-ID"));
  const brandProfileId = bag.brandProfileId ?? params.brandProfileId ?? headerBrandProfile;
  return {
    ...params,
    ...bag,
    ...(brandProfileId ? { brandProfileId } : {}),
  };
}
