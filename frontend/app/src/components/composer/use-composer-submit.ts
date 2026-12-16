import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { ApiError } from "@/lib/api";
import { userFacingErrorMessage } from "@/lib/frontend-errors";
import { useI18n } from "@/lib/i18n";
import { wallClockToInstant } from "@/lib/publishing-preferences";
import { toast } from "@medias/ui/toast";
import { useCreatePost, useDeleteAsset, useSchedulePost, useUpdatePost } from "@/lib/queries";
import type { Post } from "@/types";
import type { PublishMode } from "./composer-content";
import { clearRecovery } from "./composer-recovery";
import {
  submitProfileCopies,
  submitSinglePost,
  type SubmitEffects,
  type SubmitRequest,
} from "./composer-submit";
import { queueValidationError, validateSubmission } from "./composer-validation";
import type { ChannelDraftModel } from "./use-channel-drafts";
import type { ComposerState } from "./use-composer-state";

function submissionErrors(
  state: ComposerState,
  channels: ChannelDraftModel,
  type: PublishMode,
  t: SubmitEffects["t"],
): string[] {
  const { identity, content, targets, outcome, schedule } = state;
  const { selectedProfileIds } = targets;
  const scheduledInstant = wallClockToInstant(schedule.scheduleDate, schedule.timeZone);
  return validateSubmission({
    type,
    drafts: channels.drafts,
    attachments: state.attachments.attachments,
    selectedProfileIds,
    ownerProfileId: identity.ownerProfileId,
    profileNames: identity.profileNames,
    sharedContent: content.sharedContent,
    scheduleIsValid: scheduledInstant !== null,
    scheduleIsPast: scheduledInstant !== null && Date.parse(scheduledInstant) <= Date.now(),
    queueError: queueValidationError({
      copyCount: outcome.profileCopiesRef.current.size,
      ownerProfileId: identity.ownerProfileId,
      profileNames: identity.profileNames,
      queueSelected: schedule.selectedQueueId.length > 0,
      selectedProfileIds,
      t,
    }),
    capabilitiesPending: targets.capabilitiesPending,
    providerErrors: channels.providerErrors,
    t,
  });
}

function submitRequest(
  state: ComposerState,
  channels: ChannelDraftModel,
  type: PublishMode,
  brandProfileId: string,
  workspaceId: string | null,
): SubmitRequest {
  const { identity, content, targets, schedule, attachments } = state;
  return {
    type,
    brandProfileId,
    selectedProfileIds: targets.selectedProfileIds,
    profileIdByChannelId: new Map(
      targets.selectedChannels.map((channel) => [channel.id, channel.brand_profile_id]),
    ),
    attachments: attachments.attachments,
    files: attachments.filesRef.current,
    sharedContent: content.sharedContent,
    postId: identity.postId,
    expectedRevision: identity.revisionRef.current ?? identity.revision,
    workspaceId,
    queueId: schedule.selectedQueueId,
    scheduledAt: () => wallClockToInstant(schedule.scheduleDate, schedule.timeZone),
    buildTargets: channels.buildTargets,
  };
}

async function deleteRemovedAssets(
  removedAssetIds: readonly string[],
  deleteAsset: ReturnType<typeof useDeleteAsset>["mutateAsync"],
  t: SubmitEffects["t"],
): Promise<void> {
  let inUse = 0;
  let failed = 0;
  for (let offset = 0; offset < removedAssetIds.length; offset += 4) {
    const results = await Promise.allSettled(
      removedAssetIds.slice(offset, offset + 4).map((assetId) => deleteAsset(assetId)),
    );
    for (const result of results) {
      if (result.status !== "rejected") continue;
      if (result.reason instanceof ApiError && result.reason.code === "asset_in_use") {
        inUse += 1;
      } else {
        failed += 1;
      }
    }
  }
  if (inUse > 0) {
    const message = t("{count} removed asset(s) are still used by another post and were kept.", {
      count: inUse,
    });
    toast(message, { description: message, variant: "info" });
  }
  if (failed > 0) {
    const message = t(
      "{count} removed asset(s) could not be deleted now; unused media is reclaimed automatically.",
      { count: failed },
    );
    toast(message, { description: message, variant: "warning" });
  }
}

function useSubmitEffects(
  state: ComposerState,
  resetComposer: () => void,
  onPostSuccess: (() => void) | undefined,
): () => SubmitEffects {
  const scope = useSessionScope();
  const { t } = useI18n();
  const { refreshWorkspace } = useWorkspace();
  const createPost = useCreatePost(scope);
  const updatePost = useUpdatePost(scope);
  const schedulePost = useSchedulePost(scope);
  const deleteAsset = useDeleteAsset(scope);
  const { identity, status, outcome, attachments } = state;

  return () => {
    const namespace = identity.recoveryNamespaceRef.current;
    const composerIdentity = identity.composerIdentityRef.current;
    const syncSavedPostRevision = (saved: Pick<Post, "id" | "revision" | "updated_at">) => {
      identity.setCreatedPostId(saved.id);
      identity.setRevision(saved.revision);
      identity.setHydratedPostId(saved.id);
    };
    return {
      t,
      copiesRef: outcome.profileCopiesRef,
      batchAbortRef: outcome.batchAbortRef,
      create: createPost.mutateAsync,
      update: updatePost.mutateAsync,
      schedule: schedulePost.mutateAsync,
      setProgress: outcome.setProfileProgress,
      setErrorMessage: outcome.setErrorMessage,
      isStale: () => identity.composerIdentityRef.current !== composerIdentity,
      markDirty: status.markDirty,
      clearRecovery: () => clearRecovery(namespace),
      markClean: status.markClean,
      syncSavedPostRevision,
      adoptSavedPost: (saved) => {
        syncSavedPostRevision(saved);
        outcome.setRevisionConflict(false);
        const stillAttachedAssetIds = new Set(
          saved.attachments.map((attachment) => attachment.asset_id),
        );
        const removedAssetIds = [...attachments.removedAssetIdsRef.current].filter(
          (assetId) => !stillAttachedAssetIds.has(assetId),
        );
        attachments.removedAssetIdsRef.current = new Set();
        if (removedAssetIds.length > 0) {
          void deleteRemovedAssets(removedAssetIds, deleteAsset.mutateAsync, t);
        }
        status.markClean(saved.updated_at);
      },
      releaseComposition: () => {
        identity.setCreatedPostId(null);
        resetComposer();
      },
      refreshWorkspace,
      onPostSuccess,
    };
  };
}

export function useComposerSubmit(
  state: ComposerState,
  channels: ChannelDraftModel,
  resetComposer: () => void,
  onPostSuccess: (() => void) | undefined,
) {
  const scope = useSessionScope();
  const { t, language } = useI18n();
  const submitEffects = useSubmitEffects(state, resetComposer, onPostSuccess);
  const { identity, targets, outcome, attachments } = state;

  return async (type: PublishMode): Promise<boolean> => {
    outcome.setErrorMessage(null);
    const errors = submissionErrors(state, channels, type, t);
    outcome.setValidationErrors(errors);
    const brandProfileId = identity.ownerProfileId;
    if (errors.length > 0 || brandProfileId === null) return false;
    const effects = submitEffects();
    const needsCopies =
      targets.selectedProfileIds.length !== 1 || targets.selectedProfileIds[0] !== brandProfileId;

    outcome.setIsSubmitting(true);
    try {
      await attachments.ownershipSyncRef.current;
      const request = submitRequest(state, channels, type, brandProfileId, scope.workspaceId);
      outcome.setErrorMessage(null);
      if (type !== "queue" && (needsCopies || outcome.profileCopiesRef.current.size > 0)) {
        return await submitProfileCopies(request, effects, type);
      }
      return await submitSinglePost(request, effects);
    } catch (error) {
      if (effects.isStale()) return false;
      const details =
        error instanceof ApiError
          ? error.details.flatMap((detail) => (detail.message ? [detail.message] : []))
          : [];
      if (error instanceof ApiError && error.code === "post_revision_conflict") {
        outcome.setValidationErrors([]);
        outcome.setErrorMessage(null);
        outcome.setRevisionConflict(true);
      } else if (details.length > 0) outcome.setValidationErrors(details);
      else if (
        error instanceof ApiError &&
        error.code === "validation_error" &&
        (error.status === 400 || error.status === 422)
      ) {
        outcome.setValidationErrors([error.message]);
      } else outcome.setErrorMessage(userFacingErrorMessage(error, language));
      return false;
    } finally {
      outcome.setIsSubmitting(false);
    }
  };
}
