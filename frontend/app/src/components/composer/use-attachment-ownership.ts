import { useEffect } from "react";
import { useSessionScope } from "@/hooks/use-session-scope";
import { ApiError } from "@/lib/api";
import { userFacingErrorMessage } from "@/lib/frontend-errors";
import { useI18n, type Language } from "@/lib/i18n";
import { useUpdatePost } from "@/lib/queries";
import { assetIdsOf } from "./attachment-state";
import type { AttachmentOwner, Attachments } from "./use-attachments";

async function writeAttachmentOwnership({
  attachmentIds,
  identityAtStart,
  language,
  composerIdentityRef,
  markDirty,
  onPostSaved,
  postId,
  previousSync,
  profileId,
  setErrorMessage,
  revisionRef,
  setRevisionConflict,
  updatePost,
}: {
  attachmentIds: string[];
  composerIdentityRef: AttachmentOwner["composerIdentityRef"];
  identityAtStart: string;
  language: Language;
  markDirty: AttachmentOwner["markDirty"];
  onPostSaved: AttachmentOwner["onPostSaved"];
  postId: string;
  previousSync: Promise<void> | null;
  profileId: string;
  revisionRef: AttachmentOwner["revisionRef"];
  setErrorMessage: (message: string | null) => void;
  setRevisionConflict: (conflict: boolean) => void;
  updatePost: ReturnType<typeof useUpdatePost>;
}) {
  try {
    await previousSync;
    if (composerIdentityRef.current !== identityAtStart) return;
    const saved = await updatePost.mutateAsync({
      id: postId,
      input: {
        brand_profile_id: profileId,
        attachment_ids: attachmentIds,
        ...(revisionRef.current === null ? {} : { expected_revision: revisionRef.current }),
      },
    });
    onPostSaved?.(saved);
  } catch (error) {
    if (composerIdentityRef.current !== identityAtStart) return;
    markDirty();
    if (error instanceof ApiError && error.code === "post_revision_conflict") {
      setErrorMessage(null);
      setRevisionConflict(true);
    } else {
      setErrorMessage(userFacingErrorMessage(error, language));
    }
  }
}

export function useAttachmentOwnership({
  attachments: store,
  owner,
  postId,
  selectedProfileIds,
  setErrorMessage,
  setRevisionConflict,
}: {
  attachments: Attachments;
  owner: AttachmentOwner;
  postId: string | null;
  selectedProfileIds: readonly string[];
  setErrorMessage: (message: string | null) => void;
  setRevisionConflict: (conflict: boolean) => void;
}): void {
  const { language } = useI18n();
  const updatePost = useUpdatePost(useSessionScope());
  const { ownerProfileId, composerIdentityRef, revisionRef, markDirty, onPostSaved } = owner;
  const {
    attachments,
    pendingOwnershipAssetIds,
    removedAssetIdsRef,
    ownershipSyncAttemptedRef,
    ownershipSyncRef,
  } = store;

  useEffect(() => {
    const assetIds = pendingOwnershipAssetIds;
    if (!postId || !assetIds || assetIds.length === 0) return;
    const profileId = ownerProfileId;
    if (profileId === null || !selectedProfileIds.includes(profileId)) return;
    const fresh = assetIds.filter(
      (assetId) =>
        !ownershipSyncAttemptedRef.current.has(assetId) && !removedAssetIdsRef.current.has(assetId),
    );
    if (fresh.length === 0) return;
    for (const assetId of fresh) ownershipSyncAttemptedRef.current.add(assetId);
    const identityAtStart = composerIdentityRef.current;
    const attachmentIds = assetIdsOf(attachments);
    const claimed = new Set(attachmentIds);
    for (const assetId of fresh) {
      if (claimed.has(assetId)) continue;
      attachmentIds.push(assetId);
      claimed.add(assetId);
    }
    ownershipSyncRef.current = writeAttachmentOwnership({
      attachmentIds,
      identityAtStart,
      language,
      composerIdentityRef,
      markDirty,
      onPostSaved,
      postId,
      previousSync: ownershipSyncRef.current,
      profileId,
      revisionRef,
      setErrorMessage,
      setRevisionConflict,
      updatePost,
    });
  }, [
    attachments,
    composerIdentityRef,
    language,
    markDirty,
    onPostSaved,
    ownerProfileId,
    revisionRef,
    setRevisionConflict,
    ownershipSyncAttemptedRef,
    ownershipSyncRef,
    pendingOwnershipAssetIds,
    postId,
    removedAssetIdsRef,
    selectedProfileIds,
    setErrorMessage,
    updatePost,
  ]);
}
