import {
  ACTIVITY_LOG_CATEGORIES,
  ACTIVITY_LOG_HTTP_METHODS,
  ACTIVITY_LOG_SERVICES,
  ACTIVITY_LOG_SOURCES,
  ACTIVITY_LOG_STATUSES,
} from "@medias/observability";
import { isUuid, PLATFORM_IDS } from "@medias/domain";
import { z } from "zod";

import { booleanQuery, integerQuery, queryUuid, rfc3339, textQuery } from "./fields";

export const ActivityLogCategory = z
  .enum(ACTIVITY_LOG_CATEGORIES, { error: "category is invalid." })
  .meta({ id: "ActivityLogCategory" });

export const ActivityLogStatus = z
  .enum(ACTIVITY_LOG_STATUSES, { error: "status is invalid." })
  .meta({ id: "ActivityLogStatus" });

export const ActivityLogSource = z
  .enum(ACTIVITY_LOG_SOURCES, { error: "source is invalid." })
  .meta({ id: "ActivityLogSource" });

export const ActivityLogService = z
  .enum(ACTIVITY_LOG_SERVICES, { error: "service is invalid." })
  .meta({ id: "ActivityLogService" });

export const ActivityLogHttpMethod = z
  .enum(ACTIVITY_LOG_HTTP_METHODS, { error: "http_method is invalid." })
  .meta({ id: "ActivityLogHttpMethod" });

export const ActivityLogPlatform = z
  .enum(PLATFORM_IDS, { error: "platform is invalid." })
  .meta({ id: "ActivityLogPlatform" });

function commaListQuery(name: string, values: readonly string[], description: string) {
  const documented = z
    .array(z.enum(values, { error: `${name} is invalid.` }), { error: `${name} is invalid.` })
    .min(1)
    .meta({ description });
  return z.preprocess((raw, context) => {
    if (raw === undefined) return undefined;
    const text = z.string().safeParse(raw);
    if (!text.success) {
      context.addIssue({ code: "custom", input: raw, message: `${name} is invalid.` });
      return undefined;
    }
    const tokens = text.data
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value.length > 0);
    return tokens.length === 0 ? undefined : tokens;
  }, documented.optional());
}

const fromQuery = rfc3339("from")
  .meta({
    description: "Start of the query window, inclusive. Defaults to `to` minus `days`.\n",
    format: "date-time",
  })
  .optional();

const toQuery = rfc3339("to")
  .meta({
    description: "End of the query window, exclusive. Defaults to the current time.\n",
    format: "date-time",
  })
  .optional();

const daysQuery = integerQuery(
  "days",
  { maximum: 90, minimum: 1 },
  z.int().min(1).max(90).default(7),
).meta({
  description:
    "Lookback window in days when `from` is omitted (1 to 90, default 7). The\nwindow may never span more than 90 days.\n",
});

const categoryQuery = commaListQuery(
  "category",
  ACTIVITY_LOG_CATEGORIES,
  "Comma-separated or repeated activity categories to include.",
);

const excludeCategoryQuery = commaListQuery(
  "exclude_category",
  ACTIVITY_LOG_CATEGORIES,
  "Comma-separated or repeated activity categories to exclude.",
);

const statusQuery = commaListQuery(
  "status",
  ACTIVITY_LOG_STATUSES,
  "Comma-separated or repeated event statuses to include.",
);

const excludeStatusQuery = commaListQuery(
  "exclude_status",
  ACTIVITY_LOG_STATUSES,
  "Comma-separated or repeated event statuses to exclude.",
);

const platformQuery = commaListQuery(
  "platform",
  PLATFORM_IDS,
  "Comma-separated or repeated Platforms to include.",
);

const excludePlatformQuery = commaListQuery(
  "exclude_platform",
  PLATFORM_IDS,
  "Comma-separated or repeated Platforms to exclude.",
);

const brandProfileIdQuery = z
  .string()
  .refine((value) => value === "all" || isUuid(value), {
    error: "brand_profile_id must be a valid UUID or all.",
  })
  .meta({
    description:
      "Restricts results to one Brand Profile. `all` explicitly requests the\nworkspace-wide view even when `X-Brand-Profile-ID` is set. When omitted,\n`X-Brand-Profile-ID` is honored if present; otherwise the workspace-wide\nview is returned.\n",
  })
  .optional();

const platformAccountIdQuery = queryUuid("platform_account_id")
  .meta({ description: "Restricts results to one Platform account (Channel).", format: "uuid" })
  .optional();

const apiKeyIdQuery = queryUuid("api_key_id")
  .meta({ description: "Restricts results to one API key.", format: "uuid" })
  .optional();

const sourceQuery = commaListQuery(
  "source",
  ACTIVITY_LOG_SOURCES,
  "Comma-separated or repeated event sources to include.",
);

const serviceQuery = commaListQuery(
  "service",
  ACTIVITY_LOG_SERVICES,
  "Comma-separated or repeated services to include.",
);

const httpMethodQuery = ActivityLogHttpMethod.optional();

const httpStatusQuery = z
  .string()
  .regex(/^(?:[1-5]\d{2}|[2-5]xx)$/, "http_status must be a status code or class such as 4xx.")
  .meta({
    description:
      "Exact HTTP status code (for example `415`) or status class (`2xx`, `3xx`,\n`4xx`, `5xx`).\n",
  })
  .optional();

const routeQuery = textQuery(
  "route",
  160,
  "Route matched exactly or by prefix, for example `/api/v1/posts`.",
);

const actionQuery = textQuery(
  "action",
  100,
  "Action matched exactly or by prefix, for example `distribution.publish`.",
);

const errorCodeQuery = textQuery("error_code", 96, "Exact error code.");

const hasErrorQuery = booleanQuery("has_error").meta({
  description:
    "When true, returns failed events (`status = failed`); when false, excludes\nfailed events.\n",
});

const traceIdQuery = textQuery("trace_id", 128, "Exact distributed trace id.");

const requestIdQuery = textQuery("request_id", 128, "Exact request id.");

const postIdQuery = queryUuid("post_id")
  .meta({ description: "Restricts results to one Post.", format: "uuid" })
  .optional();

const distributionIdQuery = queryUuid("distribution_id")
  .meta({ description: "Restricts results to one Distribution.", format: "uuid" })
  .optional();

const assetIdQuery = queryUuid("asset_id")
  .meta({ description: "Restricts results to one Asset.", format: "uuid" })
  .optional();

const minDurationMsQuery = integerQuery(
  "min_duration_ms",
  { maximum: 2_147_483_647, minimum: 0 },
  z.int().min(0).max(2_147_483_647),
)
  .meta({ description: "Minimum event duration in milliseconds." })
  .optional();

const searchQuery = textQuery(
  "q",
  100,
  "Case-insensitive substring search across action, route, summary, error code,\nerror message, trace id, and request id.\n",
);

const sortQuery = z
  .enum(["occurred_at_desc", "occurred_at_asc", "duration_desc"], {
    error: "sort must be occurred_at_desc, occurred_at_asc, or duration_desc.",
  })
  .default("occurred_at_desc")
  .meta({ description: "Stable ordering for keyset pagination." });

const listLimitQuery = integerQuery(
  "limit",
  { maximum: 100, minimum: 1 },
  z.int().min(1).max(100).default(50),
).meta({ description: "Maximum entries per page (1 to 100, default 50)." });

const cursorQuery = textQuery(
  "cursor",
  1024,
  "Opaque keyset cursor from a previous response's `next_cursor`. Never an OFFSET.",
);

const afterQuery = textQuery(
  "after",
  1024,
  "Opaque tail cursor from `newest_cursor`. Returns rows written after it. Cannot be combined with `cursor` when listing.",
);

const filterShape = {
  from: fromQuery,
  to: toQuery,
  days: daysQuery,
  category: categoryQuery,
  exclude_category: excludeCategoryQuery,
  status: statusQuery,
  exclude_status: excludeStatusQuery,
  platform: platformQuery,
  exclude_platform: excludePlatformQuery,
  brand_profile_id: brandProfileIdQuery,
  platform_account_id: platformAccountIdQuery,
  api_key_id: apiKeyIdQuery,
  source: sourceQuery,
  service: serviceQuery,
  http_method: httpMethodQuery,
  http_status: httpStatusQuery,
  route: routeQuery,
  action: actionQuery,
  error_code: errorCodeQuery,
  has_error: hasErrorQuery,
  trace_id: traceIdQuery,
  request_id: requestIdQuery,
  post_id: postIdQuery,
  distribution_id: distributionIdQuery,
  asset_id: assetIdQuery,
  min_duration_ms: minDurationMsQuery,
  q: searchQuery,
};

export const listQuery = z.object({
  ...filterShape,
  sort: sortQuery,
  limit: listLimitQuery,
  cursor: cursorQuery,
  after: afterQuery,
});

const histogramBucketsQuery = integerQuery(
  "buckets",
  { maximum: 96, minimum: 12 },
  z.int().min(12).max(96).default(48),
).meta({ description: "Target number of histogram buckets (12 to 96, default 48)." });

export const histogramQuery = z.object({
  ...filterShape,
  buckets: histogramBucketsQuery,
});

const exportLimitQuery = integerQuery(
  "limit",
  { maximum: 5000, minimum: 1 },
  z.int().min(1).max(5000).default(1000),
).meta({ description: "Maximum entries to export (1 to 5000, default 1000)." });

const exportFormatQuery = z
  .enum(["ndjson", "csv", "json"], {
    error: "format must be ndjson, csv, or json.",
  })
  .default("ndjson")
  .meta({ description: "Export media format: `ndjson` (default), `csv`, or `json`." });

export const exportQuery = z.object({
  ...filterShape,
  sort: sortQuery,
  format: exportFormatQuery,
  limit: exportLimitQuery,
  cursor: cursorQuery,
  after: afterQuery,
});

export const traceParams = z.object({
  traceId: z
    .string()
    .refine(
      (value) => value.length >= 8 && value.length <= 128 && !/[\s\u0000-\u001f\u007f]/.test(value),
      "traceId must contain 8 to 128 characters without whitespace or control characters.",
    )
    .meta({ description: "Distributed trace id to resolve within the active workspace." }),
});

export const requestHeaders = z.object({
  "X-Brand-Profile-ID": z.string().optional().meta({
    description:
      "Brand Profile UUID used when `brand_profile_id` is omitted; `all` or an\nabsent header requests the workspace-wide view.\n",
  }),
});

const sharedQueryComponents = {
  from: "LogsFrom",
  to: "LogsTo",
  days: "LogsDays",
  category: "LogsCategory",
  exclude_category: "LogsExcludeCategory",
  status: "LogsStatus",
  exclude_status: "LogsExcludeStatus",
  platform: "LogsPlatform",
  exclude_platform: "LogsExcludePlatform",
  brand_profile_id: "LogsBrandProfileId",
  platform_account_id: "LogsPlatformAccountId",
  api_key_id: "LogsApiKeyId",
  source: "LogsSource",
  service: "LogsService",
  http_method: "LogsHttpMethod",
  http_status: "LogsHttpStatus",
  route: "LogsRoute",
  action: "LogsAction",
  error_code: "LogsErrorCode",
  has_error: "LogsHasError",
  trace_id: "LogsTraceId",
  request_id: "LogsRequestId",
  post_id: "LogsPostId",
  distribution_id: "LogsDistributionId",
  asset_id: "LogsAssetId",
  min_duration_ms: "LogsMinDurationMs",
  q: "LogsSearch",
} as const;

export const MULTI_VALUE_FILTERS = [
  "category",
  "exclude_category",
  "status",
  "exclude_status",
  "platform",
  "exclude_platform",
  "source",
  "service",
] as const;

export const listQueryComponents = {
  ...sharedQueryComponents,
  sort: "LogsSort",
  limit: "LogsListLimit",
  cursor: "LogsCursor",
  after: "LogsAfter",
} as const;

export const histogramQueryComponents = {
  ...sharedQueryComponents,
  buckets: "LogsHistogramBuckets",
} as const;

export const exportQueryComponents = {
  ...sharedQueryComponents,
  sort: "LogsSort",
  format: "LogsExportFormat",
  limit: "LogsExportLimit",
  cursor: "LogsCursor",
  after: "LogsAfter",
} as const;
