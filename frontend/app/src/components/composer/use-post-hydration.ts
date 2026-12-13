import { useEffect, useEffectEvent } from "react";
import { useSessionScope } from "@/hooks/use-session-scope";
import { usePlatforms } from "@/lib/queries";
import type { Post } from "@/types";
import { postAttachmentEntries, withPostAttachments } from "./attachment-state";
import { overridesFromPost } from "./channel-drafts";
import { attachmentOverridesFromPost } from "./composer-content";
import type { ComposerState } from "./use-composer-state";

function postChannelIds(post: Post): string[] {
  const channelIds = new Set<string>(post.targets.map((target) => target.platform_account_id));
  for (const distribution of post.distributions) {
    if (distribution.platform_account_id) channelIds.add(distribution.platform_account_id);
  }
  return [...channelIds];
}

type HydrationOptions = {
  post: Post;
  postId: string;
  discardLocalEdits: boolean;
  cancelUploads: ComposerState["attachments"]["cancelUploads"];
  loadDraftSchedule: ComposerState["schedule"]["loadDraftSchedule"];
  loadScheduledInstant: ComposerState["schedule"]["loadScheduledInstant"];
  markClean: ComposerState["status"]["markClean"];
  platformByAccountId: ComposerState["targets"]["platformByAccountId"];
  removedAssetIdsRef: ComposerState["attachments"]["removedAssetIdsRef"];
  resetAttachments: ComposerState["attachments"]["reset"];
  setAttachmentOverrides: ComposerState["attachments"]["setAttachmentOverrides"];
  setAttachments: ComposerState["attachments"]["setAttachments"];
  setChannelOverrides: ComposerState["content"]["setChannelOverrides"];
  setHydratedPostId: ComposerState["identity"]["setHydratedPostId"];
  setPublishMode: ComposerState["schedule"]["setPublishMode"];
  setSelectedChannelIds: ComposerState["targets"]["setSelectedChannelIds"];
  setSelectedQueueId: ComposerState["schedule"]["setSelectedQueueId"];
  setSharedContent: ComposerState["content"]["setSharedContent"];
};

function applyPostHydration(input: HydrationOptions): void {
  if (input.discardLocalEdits) {
    input.cancelUploads();
    input.resetAttachments();
  }
  const scheduledAt = input.post.distributions.find(
    (distribution) => distribution.status === "scheduled" && distribution.scheduled_at,
  )?.scheduled_at;
  input.setHydratedPostId(input.postId);
  input.setSharedContent(input.post.default_text);
  input.setChannelOverrides(overridesFromPost(input.post, input.platformByAccountId));
  input.setAttachmentOverrides(attachmentOverridesFromPost(input.post));
  input.setSelectedChannelIds(postChannelIds(input.post));
  if (input.post.queue_membership) {
    input.setSelectedQueueId(input.post.queue_membership.queue_id);
    input.setPublishMode("queue");
  } else if (scheduledAt) {
    input.loadScheduledInstant(scheduledAt);
    input.setPublishMode("schedule");
  } else if (input.discardLocalEdits) {
    input.loadDraftSchedule();
  }
  if (input.discardLocalEdits) input.setAttachments(postAttachmentEntries(input.post));
  input.markClean(input.post.updated_at);
  if (input.discardLocalEdits) input.removedAssetIdsRef.current = new Set();
}

function usePostAttachmentMerge({
  post,
  dirtyRef,
  removedAssetIdsRef,
  setAttachments,
}: {
  post: Post | undefined;
  dirtyRef: ComposerState["status"]["dirtyRef"];
  removedAssetIdsRef: ComposerState["attachments"]["removedAssetIdsRef"];
  setAttachments: ComposerState["attachments"]["setAttachments"];
}): void {
  useEffect(() => {
    if (!post) return;
    setAttachments((previous) =>
      withPostAttachments(previous, post, removedAssetIdsRef.current, dirtyRef.current),
    );
  }, [dirtyRef, post, removedAssetIdsRef, setAttachments]);
}

export function usePostHydration({
  identity,
  status,
  content,
  targets,
  schedule,
  attachments,
  forcePostHydrationRef,
}: ComposerState): void {
  const scope = useSessionScope();
  const platformsPending = usePlatforms(scope, { brandProfileId: null }).isPending;
  const { postId, hydratedPostId, setHydratedPostId, ownerProfileId } = identity;
  const post = identity.postQuery.data;
  const { markClean, dirtyRef } = status;
  const { setSharedContent, setChannelOverrides } = content;
  const { platformByAccountId, setSelectedChannelIds } = targets;
  const { loadScheduledInstant, loadDraftSchedule, setPublishMode, setSelectedQueueId } = schedule;
  const {
    cancelUploads,
    reset: resetAttachments,
    setAttachments,
    setAttachmentOverrides,
    removedAssetIdsRef,
  } = attachments;

  const hydratePost = useEffectEvent((nextPost: Post, nextPostId: string) => {
    const discardLocalEdits = forcePostHydrationRef.current;
    forcePostHydrationRef.current = false;
    applyPostHydration({
      post: nextPost,
      postId: nextPostId,
      discardLocalEdits,
      cancelUploads,
      loadDraftSchedule,
      loadScheduledInstant,
      markClean,
      platformByAccountId,
      removedAssetIdsRef,
      resetAttachments,
      setAttachmentOverrides,
      setAttachments,
      setChannelOverrides,
      setHydratedPostId,
      setPublishMode,
      setSelectedChannelIds,
      setSelectedQueueId,
      setSharedContent,
    });
  });

  useEffect(() => {
    const canHydrate =
      scope.isSignedIn && ownerProfileId !== null && post && postId && hydratedPostId !== postId;
    if (!canHydrate || platformsPending) return;
    const timer = window.setTimeout(() => hydratePost(post, postId), 0);
    return () => window.clearTimeout(timer);
  }, [hydratedPostId, ownerProfileId, platformsPending, post, postId, scope.isSignedIn]);

  usePostAttachmentMerge({ post, dirtyRef, removedAssetIdsRef, setAttachments });
}
