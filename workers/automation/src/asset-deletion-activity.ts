import { elapsedMilliseconds } from "@medias/observability";
import type { Effect } from "effect";

import { recordActivitySpan } from "./activity-logs";

export interface AssetDeletionActivityRow {
  readonly brand_profile_id: string | null;
  readonly file_size: number | string | null;
  readonly height: number | null;
  readonly id: string;
  readonly mime_type: string | null;
  readonly org_id: string;
  readonly width: number | null;
}

export interface AssetDeletionActivityInput {
  readonly claimed?: number;
  readonly completed?: boolean;
  readonly deleted?: number;
  readonly errorMessage?: string;
  readonly remaining?: number;
  readonly skipped?: boolean;
}

function optionalNumber(value: number | string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function baseDeletionDetails(row: AssetDeletionActivityRow) {
  return {
    bytes: optionalNumber(row.file_size),
    content_type: row.mime_type,
    height: row.height,
    width: row.width,
  };
}

export function assetDeletionProgress(
  claimed: { readonly length: number },
  cleanup: { readonly deletedObjects: number },
  remaining: number,
  completed: boolean,
): AssetDeletionActivityInput {
  return { claimed: claimed.length, completed, deleted: cleanup.deletedObjects, remaining };
}

export function recordAssetDeletionActivity(
  row: AssetDeletionActivityRow,
  startedAt: number,
  input: AssetDeletionActivityInput = {},
): Effect.Effect<void> {
  if (input.skipped) {
    return recordActivitySpan({
      action: "asset.delete",
      assetId: row.id,
      brandProfileId: row.brand_profile_id,
      category: "media",
      details: baseDeletionDetails(row),
      durationMs: elapsedMilliseconds(startedAt),
      orgId: row.org_id,
      status: "skipped",
    });
  }
  const details = {
    ...baseDeletionDetails(row),
    claimed_objects: input.claimed ?? 0,
    deleted_objects: input.deleted ?? 0,
    remaining_objects: input.remaining ?? 0,
  };
  const failed = input.errorMessage !== undefined;
  return recordActivitySpan({
    action: "asset.delete",
    assetId: row.id,
    brandProfileId: row.brand_profile_id,
    category: "media",
    details,
    durationMs: elapsedMilliseconds(startedAt),
    ...(failed
      ? {
          errorCode: "asset_delete_failed",
          errorMessage: input.errorMessage,
          retryable: true,
          status: "retrying" as const,
        }
      : {}),
    orgId: row.org_id,
    status: failed ? "retrying" : input.completed ? "succeeded" : "skipped",
  });
}
