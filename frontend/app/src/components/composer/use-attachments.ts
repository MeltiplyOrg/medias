import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { toast } from "@meltiply/ui/toast";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import { resumableUploadForFile, type AssetUploadTask } from "@/lib/upload";
import type { Asset, Post } from "@/types";
import {
  movedAttachment,
  needsFileReselection,
  selectionPositions,
  toggledSelection,
  withAssetUpdate,
  withoutSelectedAsset,
  type AttachmentEntry,
  type AttachmentOverrides,
  type ReplacedSelections,
} from "./attachment-state";
import { beginUpload } from "./attachment-upload";
import { partitionDuplicateFiles } from "./duplicate-files";

export interface AttachmentOwner {
  ownerProfileId: string | null;
  composerIdentityRef: RefObject<string>;
  postIdRef: RefObject<string | null>;
  revisionRef: RefObject<number | null>;
  markDirty: () => void;
  onPostSaved?: (post: Post) => void;
}

function useAttachmentStore() {
  const [attachments, setAttachments] = useState<AttachmentEntry[]>([]);
  const [attachmentOverrides, setAttachmentOverrides] = useState<AttachmentOverrides>({});
  const [pendingOwnershipAssetIds, setPendingOwnershipAssetIds] = useState<string[] | null>(null);
  const attachmentsRef = useRef<AttachmentEntry[]>([]);
  const attachmentOverridesRef = useRef<AttachmentOverrides>({});
  const tasksRef = useRef(new Map<string, AssetUploadTask>());
  const filesRef = useRef(new Map<string, File>());
  const objectUrlsRef = useRef(new Set<string>());
  const removedAssetIdsRef = useRef<Set<string>>(new Set());
  const detachedKeysRef = useRef<Set<string>>(new Set());
  const ownershipSyncAttemptedRef = useRef(new Set<string>());
  const ownershipSyncRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    attachmentOverridesRef.current = attachmentOverrides;
  }, [attachmentOverrides]);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    const tasks = tasksRef.current;
    const files = filesRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
      for (const task of tasks.values()) void task.cancel();
      tasks.clear();
      files.clear();
    };
  }, []);

  const cancelUploads = useCallback(() => {
    for (const task of tasksRef.current.values()) void task.cancel();
    tasksRef.current.clear();
    filesRef.current.clear();
  }, []);

  const reset = useCallback(() => {
    setAttachments([]);
    setAttachmentOverrides({});
    setPendingOwnershipAssetIds(null);
    removedAssetIdsRef.current = new Set();
    detachedKeysRef.current = new Set();
    ownershipSyncAttemptedRef.current = new Set();
    ownershipSyncRef.current = null;
  }, []);

  return {
    attachments,
    setAttachments,
    attachmentOverrides,
    setAttachmentOverrides,
    pendingOwnershipAssetIds,
    setPendingOwnershipAssetIds,
    attachmentsRef,
    attachmentOverridesRef,
    tasksRef,
    filesRef,
    objectUrlsRef,
    removedAssetIdsRef,
    detachedKeysRef,
    ownershipSyncAttemptedRef,
    ownershipSyncRef,
    cancelUploads,
    reset,
  };
}
type AttachmentStore = ReturnType<typeof useAttachmentStore>;

function detachAttachment(
  store: AttachmentStore,
  target: AttachmentEntry,
  retireAsset = true,
): ReplacedSelections {
  store.detachedKeysRef.current.add(target.key);
  const task = target.task ?? store.tasksRef.current.get(target.key);
  store.tasksRef.current.delete(target.key);
  store.filesRef.current.delete(target.key);
  if (task) void task.cancel();
  if (target.previewUrl) {
    URL.revokeObjectURL(target.previewUrl);
    store.objectUrlsRef.current.delete(target.previewUrl);
  }
  store.setAttachments((previous) => previous.filter((entry) => entry.key !== target.key));
  const { assetId } = target;
  if (!assetId || !retireAsset) return [];
  store.removedAssetIdsRef.current.add(assetId);
  store.setPendingOwnershipAssetIds((previous) =>
    previous ? previous.filter((id) => id !== assetId) : previous,
  );
  const positions = selectionPositions(store.attachmentOverridesRef.current, assetId);
  if (positions.length > 0) {
    store.setAttachmentOverrides((previous) => withoutSelectedAsset(previous, assetId));
  }
  return positions;
}

type Translate = ReturnType<typeof useI18n>["t"];

function dedupeFiles(
  store: AttachmentStore,
  files: readonly File[],
  t: Translate,
  replaceKey: string | null = null,
): File[] {
  const existing = store.attachmentsRef.current.flatMap((entry) => {
    if (entry.key === replaceKey) return [];
    const file = store.filesRef.current.get(entry.key);
    return file ? [file] : [];
  });
  const partition = partitionDuplicateFiles(files, existing);
  for (const duplicate of partition.duplicates) {
    const message = t("{name} is already attached. The duplicate was not added.", {
      name: duplicate.name,
    });
    toast(message, { description: message, variant: "warning" });
  }
  return partition.unique;
}

function useFileUploads(store: AttachmentStore, owner: AttachmentOwner) {
  const scope = useSessionScope();
  const { t, language } = useI18n();
  const { ownerProfileId, composerIdentityRef, postIdRef, markDirty } = owner;

  const startUpload = (
    file: File,
    key: string,
    index: number | null,
    replaced: ReplacedSelections | null,
  ) => {
    if (!scope.isSignedIn || ownerProfileId === null) return;
    const context = {
      ...store,
      brandProfileId: ownerProfileId,
      workspaceId: scope.workspaceId,
      language,
      composerIdentityRef,
      postIdRef,
      markDirty,
    };
    beginUpload(context, file, key, index, replaced);
  };

  const replaceRow = (file: File, key: string, index: number) => {
    const outgoing = store.attachmentsRef.current[index];
    const resumedAssetId =
      outgoing && needsFileReselection(outgoing) && scope.isSignedIn && ownerProfileId !== null
        ? resumableUploadForFile(file, ownerProfileId, scope.workspaceId)?.assetId
        : undefined;
    const retireAsset = resumedAssetId === undefined || resumedAssetId !== outgoing?.assetId;
    startUpload(file, key, index, outgoing ? detachAttachment(store, outgoing, retireAsset) : null);
  };

  const indexOfKey = (key: string) =>
    store.attachmentsRef.current.findIndex((attachment) => attachment.key === key);

  const addFiles = (files: readonly File[], replaceKey: string | null) => {
    const uniqueFiles = dedupeFiles(store, files, t, replaceKey);
    if (uniqueFiles.length === 0) return;
    const index = replaceKey ? indexOfKey(replaceKey) : -1;
    uniqueFiles.forEach((file, offset) => {
      const key = `upload-${crypto.randomUUID()}`;
      if (offset === 0 && index >= 0) {
        replaceRow(file, key, index);
        return;
      }
      startUpload(file, key, index >= 0 ? index + offset : null, null);
    });
  };

  const dropFiles = (files: readonly File[]) => {
    if (!scope.isSignedIn || ownerProfileId === null) {
      toast(t("Upload failed"), {
        variant: "error",
        description: t("Select a Brand Profile before uploading media."),
      });
      return;
    }
    for (const file of dedupeFiles(store, files, t)) {
      startUpload(file, `upload-${crypto.randomUUID()}`, null, null);
    }
  };

  const retry = (key: string) => {
    if (store.detachedKeysRef.current.has(key)) return;
    const file = store.filesRef.current.get(key);
    const index = indexOfKey(key);
    if (!file || index < 0) return;
    replaceRow(file, `upload-retry-${crypto.randomUUID()}`, index);
  };

  const remove = (key: string) => {
    if (store.detachedKeysRef.current.has(key)) return;
    const target = store.attachmentsRef.current[indexOfKey(key)];
    if (!target) return;
    detachAttachment(store, target);
    if (target.assetId) {
      const message = t(
        "Attachment removed. Unused media is queued for deletion when this draft is saved.",
      );
      toast(message, { description: message, variant: "info" });
    }
    markDirty();
  };

  return { addFiles, dropFiles, retry, remove };
}

function useAttachmentEdits(store: AttachmentStore, markDirty: () => void) {
  const { setAttachments } = store;
  const applyAssetUpdate = useCallback(
    (asset: Asset) => setAttachments((previous) => withAssetUpdate(previous, asset)),
    [setAttachments],
  );

  const move = (index: number, delta: number) => {
    store.setAttachments((previous) => movedAttachment(previous, index, delta));
    markDirty();
  };

  const toggleForChannel = (channelId: string, assetId: string) => {
    store.setAttachmentOverrides((previous) =>
      toggledSelection(previous, store.attachmentsRef.current, channelId, assetId),
    );
    markDirty();
  };

  const setForChannel = (channelId: string, attachmentIds: string[] | null) => {
    store.setAttachmentOverrides((previous) => {
      const next = { ...previous };
      if (attachmentIds === null) delete next[channelId];
      else next[channelId] = attachmentIds;
      return next;
    });
    markDirty();
  };

  return { applyAssetUpdate, move, toggleForChannel, setForChannel };
}

export function useAttachments(owner: AttachmentOwner) {
  const store = useAttachmentStore();
  return {
    ...store,
    ...useFileUploads(store, owner),
    ...useAttachmentEdits(store, owner.markDirty),
  };
}
export type Attachments = ReturnType<typeof useAttachments>;
