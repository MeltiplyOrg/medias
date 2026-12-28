import { elapsedMilliseconds } from "@medias/observability";
import { Cause, Effect, Exit } from "effect";

import { automationErrorFields, recordActivitySpan } from "./activity-logs";
import type { AssetWorkflowOutcome } from "./asset-workflow-tracing";
import type { AutomationError } from "./errors";
import type { AssetWorkflowPayload } from "./messages";
import type { ProcessingAsset, ProcessingSource } from "./asset-processing";

export interface AssetSpanState {
  asset: ProcessingAsset | null;
  source: ProcessingSource | null;
}

interface PromotionDetails {
  bytes?: number;
  content_type?: string;
}

function promotionDetails(
  asset: ProcessingAsset | null,
  source: ProcessingSource | null,
): PromotionDetails {
  if (source !== null) return { bytes: source.bytes, content_type: source.contentType };
  if (asset?.mime_type) return { content_type: asset.mime_type };
  return {};
}

export function recordAssetWorkflowExit(input: {
  readonly exit: Exit.Exit<AssetWorkflowOutcome, AutomationError>;
  readonly payload: AssetWorkflowPayload;
  readonly spanState: AssetSpanState;
  readonly startedAt: number;
}): Effect.Effect<AssetWorkflowOutcome, AutomationError> {
  const { exit, payload, spanState, startedAt } = input;
  const { asset, source } = spanState;
  if (Exit.isSuccess(exit)) {
    const outcome = exit.value;
    const status =
      outcome.outcome === "processed"
        ? "succeeded"
        : outcome.outcome === "skipped"
          ? "skipped"
          : "failed";
    return recordActivitySpan({
      action: "asset.promote",
      assetId: payload.asset_id,
      attempt: 1,
      brandProfileId: asset?.brand_profile_id ?? null,
      category: "media",
      details: {
        ...promotionDetails(asset, source),
        ...(outcome.code === undefined ? {} : { rejection_reason: outcome.code }),
      },
      durationMs: elapsedMilliseconds(startedAt),
      errorCode: outcome.code ?? null,
      errorMessage: outcome.message ?? null,
      orgId: payload.organization_id,
      status,
    }).pipe(Effect.as(outcome));
  }
  const fields = automationErrorFields(Cause.squash(exit.cause));
  const code = fields.errorCode ?? "asset_processing_failed";
  return recordActivitySpan({
    action: "asset.promote",
    assetId: payload.asset_id,
    attempt: 1,
    brandProfileId: asset?.brand_profile_id ?? null,
    category: "media",
    details: {
      ...promotionDetails(asset, source),
      rejection_reason: code,
    },
    durationMs: elapsedMilliseconds(startedAt),
    errorCode: code,
    errorMessage: fields.errorMessage ?? "Asset processing failed.",
    orgId: payload.organization_id,
    retryable: fields.retryable,
    status: fields.retryable === true ? "retrying" : "failed",
  }).pipe(Effect.andThen(Effect.failCause(exit.cause)));
}
