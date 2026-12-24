import { useCallback, useEffect, useRef } from "react";
import { useSessionScope } from "@/hooks/use-session-scope";
import { defaultSignatureTemplate } from "@/lib/publishing-preferences";
import { usePublishingPreferences } from "@/lib/queries";
import type { Post } from "@/types";
import { useAttachments } from "./use-attachments";
import { useComposerContent } from "./use-composer-content";
import { useComposerIdentity } from "./use-composer-identity";
import { useComposerOutcome } from "./use-composer-outcome";
import { useComposerSchedule, type ComposerQueueSeed } from "./use-composer-schedule";
import { useComposerTargets } from "./use-composer-targets";
import { useDraftStatus } from "./use-draft-status";

export function useComposerState(
  initialPostId: string | undefined,
  initialDate: Date | string | undefined,
  initialQueue?: ComposerQueueSeed,
) {
  const identity = useComposerIdentity(initialPostId, initialQueue?.brandProfileId);
  const { ownerProfileId, composerIdentity, composerIdentityRef, postIdRef } = identity;
  const preferences = usePublishingPreferences(useSessionScope()).data;
  const status = useDraftStatus();
  const content = useComposerContent();
  const targets = useComposerTargets(composerIdentity, ownerProfileId);
  const outcome = useComposerOutcome(composerIdentity);
  const forcePostHydrationRef = useRef(false);
  const attachmentOwner = {
    ownerProfileId,
    composerIdentityRef,
    postIdRef,
    revisionRef: identity.revisionRef,
    markDirty: status.markDirty,
    onPostSaved: (post: Post) => identity.setRevision(post.revision),
  };
  const attachments = useAttachments(attachmentOwner);
  const schedule = useComposerSchedule({
    initialDate,
    initialPostId,
    initialQueueId: initialQueue?.id,
    timeZone: preferences?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    selectedProfileIds: targets.selectedProfileIds,
  });
  return {
    identity,
    status,
    content,
    targets,
    outcome,
    attachments,
    attachmentOwner,
    schedule,
    forcePostHydrationRef,
    signatureTemplate: defaultSignatureTemplate(preferences?.signature_templates ?? [])?.body,
  };
}
export type ComposerState = ReturnType<typeof useComposerState>;

export function useComposerReset({
  identity,
  status,
  content,
  targets,
  outcome,
  attachments,
  schedule,
}: ComposerState): () => void {
  const { composerIdentity, ownerAdoption, setCreatedPostId, setHydratedPostId, setRevision } =
    identity;
  const { markClean } = status;
  const { setSelectedChannelIds } = targets;
  const resetContent = content.reset;
  const resetOutcome = outcome.reset;
  const resetAttachments = attachments.reset;
  const resetSchedule = schedule.reset;
  const { cancelUploads } = attachments;

  const resetComposer = useCallback(() => {
    resetOutcome();
    resetContent();
    resetAttachments();
    resetSchedule();
    setSelectedChannelIds(null);
    setHydratedPostId(null);
    setRevision(null);
    markClean(null);
  }, [
    markClean,
    resetAttachments,
    resetContent,
    resetOutcome,
    resetSchedule,
    setHydratedPostId,
    setRevision,
    setSelectedChannelIds,
  ]);

  const seenIdentityRef = useRef<string | null>(null);
  useEffect(() => {
    if (seenIdentityRef.current === null) {
      seenIdentityRef.current = composerIdentity;
      return;
    }
    if (seenIdentityRef.current === composerIdentity) return;
    const adoptedOwner =
      ownerAdoption?.from === seenIdentityRef.current && ownerAdoption.to === composerIdentity;
    seenIdentityRef.current = composerIdentity;
    if (adoptedOwner) return;
    cancelUploads();
    setCreatedPostId(null);
    resetComposer();
  }, [cancelUploads, composerIdentity, ownerAdoption, resetComposer, setCreatedPostId]);

  return resetComposer;
}
