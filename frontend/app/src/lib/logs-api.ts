import type { ActivityLogHistogramQueryParams, ActivityLogQueryParams } from "@/types";
import { client, unwrapOp, workspaceHeaders, type ApiRequestOptions } from "./api";

const BRAND_HEADER = { "X-Brand-Profile-ID": "all" };

function logRequestContext(workspaceId: string | null, signal: AbortSignal) {
  return { headers: workspaceHeaders(workspaceId), signal, cache: "no-store" as const };
}

function logQueryOptions<Query extends object>(
  workspaceId: string | null,
  query: Query,
  signal: AbortSignal,
) {
  return {
    ...logRequestContext(workspaceId, signal),
    params: { query, header: BRAND_HEADER },
  };
}

export function listActivityLogs(
  workspaceId: string | null,
  params: ActivityLogQueryParams,
  options?: ApiRequestOptions,
) {
  return unwrapOp<"listActivityLogs">(
    (signal) => client().GET("/logs", logQueryOptions(workspaceId, params, signal)),
    options?.signal,
  );
}

export function getActivityLogHistogram(
  workspaceId: string | null,
  params: ActivityLogHistogramQueryParams,
  options?: ApiRequestOptions,
) {
  return unwrapOp<"getActivityLogHistogram">(
    (signal) => client().GET("/logs/histogram", logQueryOptions(workspaceId, params, signal)),
    options?.signal,
  );
}

export function getActivityLogTrace(
  workspaceId: string | null,
  traceId: string,
  options?: ApiRequestOptions,
) {
  return unwrapOp<"getActivityLogTrace">(
    (signal) =>
      client().GET("/logs/traces/{traceId}", {
        ...logRequestContext(workspaceId, signal),
        params: { path: { traceId } },
      }),
    options?.signal,
  );
}
