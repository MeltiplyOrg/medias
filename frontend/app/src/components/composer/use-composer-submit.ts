import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { ApiError } from "@/lib/api";
import { userFacingErrorMessage } from "@/lib/frontend-errors";
import { useI18n } from "@/lib/i18n";
import { wallClockToInstant } from "@/lib/publishing-preferences";
import { useCreatePost, useSchedulePost, useUpdatePost } from "@/lib/queries";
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
    expectedRevision: identity.revision,
    workspaceId,
    queueId: schedule.selectedQueueId,
    scheduledAt: () => wallClockToInstant(schedule.scheduleDate, schedule.timeZone),
    buildTargets: channels.buildTargets,
  };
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
        attachments.removedAssetIdsRef.current = new Set();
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
    const request = submitRequest(state, channels, type, brandProfileId, scope.workspaceId);
    const needsCopies =
      targets.selectedProfileIds.length !== 1 || targets.selectedProfileIds[0] !== brandProfileId;

    outcome.setIsSubmitting(true);
    try {
      await attachments.ownershipSyncRef.current;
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
