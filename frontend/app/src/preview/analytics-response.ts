import { Schema } from "effect";

import { filterDashboard, filterPosts, previewAnalytics } from "./analytics-filters";
import { previewObjectSchema, type PreviewOperation, type PreviewResponse } from "./contract-types";

export function previewAnalyticsResponse(
  operations: readonly PreviewOperation[],
  operationId: string,
  request: Request,
): PreviewResponse | undefined {
  if (operationId !== "getAnalyticsDashboard" && operationId !== "getAnalyticsPosts") {
    return undefined;
  }
  const data = previewAnalytics((seeded) =>
    structuredClone(operations.find((operation) => operation.operationId === seeded)?.success.body),
  );
  const query = new URL(request.url).searchParams;
  const body =
    operationId === "getAnalyticsDashboard"
      ? filterDashboard(data, query)
      : filterPosts(data, query);
  return {
    status: 200,
    body: Schema.decodeUnknownSync(previewObjectSchema)(structuredClone(body)),
  };
}
