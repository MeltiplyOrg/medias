import type { RefObject } from "react";
import { toast } from "@meltiply/ui/toast";
import type { useCreatePost, useSchedulePost, useUpdatePost } from "@/lib/queries";
import type { CreatePostInput, Post, UpdatePostInput } from "@/types";
import { assetIdsOf, type AttachmentEntry } from "./attachment-state";
import type { PublishMode } from "./composer-content";
import type { PostTargetDraft } from "./platform-settings";
import { persistProfileCopies, type ProfileCopy, type ProfileCopyProgress } from "./profile-copies";
import type { Translate } from "./provider-descriptor";

export interface SubmitRequest {
  type: PublishMode;
  brandProfileId: string;
  selectedProfileIds: readonly string[];
  profileIdByChannelId: ReadonlyMap<string, string | null>;
  attachments: readonly AttachmentEntry[];
  files: ReadonlyMap<string, File>;
  sharedContent: string;
  postId: string | null;
  expectedRevision: number | null;
  workspaceId: string | null;
  queueId: string;
  scheduledAt: () => string | null;
  buildTargets: (purpose?: "draft" | "publication") => PostTargetDraft[];
}

export interface SubmitEffects {
  t: Translate;
  copiesRef: RefObject<Map<string, ProfileCopy>>;
  batchAbortRef: RefObject<AbortController | null>;
  create: ReturnType<typeof useCreatePost>["mutateAsync"];
  update: ReturnType<typeof useUpdatePost>["mutateAsync"];
  schedule: ReturnType<typeof useSchedulePost>["mutateAsync"];
  setProgress: (change: (previous: ProfileCopyProgress[]) => ProfileCopyProgress[]) => void;
  setErrorMessage: (message: string) => void;
  isStale: () => boolean;
  markDirty: () => void;
  clearRecovery: () => void;
  markClean: (savedAt: string | null) => void;
  syncSavedPostRevision: (post: Pick<Post, "id" | "revision" | "updated_at">) => void;
  adoptSavedPost: (
    post: Pick<Post, "id" | "revision" | "updated_at"> & {
      attachments: readonly { asset_id: string }[];
    },
  ) => void;
  releaseComposition: () => void;
  refreshWorkspace: () => Promise<void>;
  onPostSuccess: (() => void) | undefined;
}

function targetsByProfile(
  request: SubmitRequest,
  purpose: "draft" | "publication",
): Map<string, PostTargetDraft[]> {
  const grouped = new Map<string, PostTargetDraft[]>();
  for (const target of request.buildTargets(purpose)) {
    const profileId = request.profileIdByChannelId.get(target.platform_account_id);
    if (!profileId) continue;
    const targets = grouped.get(profileId);
    if (targets) targets.push(target);
    else grouped.set(profileId, [target]);
  }
  return grouped;
}

function persistCopies(
  request: SubmitRequest,
  effects: SubmitEffects,
  mode: "draft" | "schedule" | "now",
  signal: AbortSignal,
): Promise<boolean> {
  return persistProfileCopies({
    profileIds: request.selectedProfileIds,
    sourceProfileId: request.brandProfileId,
    sourcePostId: request.postId,
    sourceRevision: request.expectedRevision,
    sharedContent: request.sharedContent,
    targetsByProfile: targetsByProfile(request, "draft"),
    publicationTargetsByProfile:
      mode === "draft" ? new Map() : targetsByProfile(request, "publication"),
    attachments: request.attachments.flatMap((attachment) =>
      attachment.assetId
        ? [
            {
              assetId: attachment.assetId,
              name: attachment.name,
              mimeType: attachment.mimeType,
              file: request.files.get(attachment.key),
            },
          ]
        : [],
    ),
    mode,
    scheduledAt: mode === "schedule" ? request.scheduledAt() : null,
    workspaceId: request.workspaceId,
    copies: effects.copiesRef.current,
    signal,
    create: effects.create,
    update: effects.update,
    schedule: effects.schedule,
    onProgress: (progress) => {
      if (signal.aborted) return;
      effects.setProgress((previous) => [
        ...previous.filter((entry) => entry.profileId !== progress.profileId),
        progress,
      ]);
    },
  });
}

export async function submitProfileCopies(
  request: SubmitRequest,
  effects: SubmitEffects,
  mode: "draft" | "schedule" | "now",
): Promise<boolean> {
  const { t } = effects;
  const controller = new AbortController();
  effects.batchAbortRef.current = controller;
  effects.setProgress(() => []);
  const succeeded = await persistCopies(request, effects, mode, controller.signal);
  if (controller.signal.aborted || effects.isStale()) return false;
  const anchor = effects.copiesRef.current.get(request.brandProfileId);
  const sourceRevision =
    mode === "draft" &&
    request.selectedProfileIds.includes(request.brandProfileId) &&
    anchor?.postId &&
    anchor.revision !== undefined &&
    anchor.updatedAt
      ? {
          id: anchor.postId,
          revision: anchor.revision,
          updated_at: anchor.updatedAt,
          attachments: (anchor.attachmentIds ?? assetIdsOf(request.attachments)).map(
            (asset_id) => ({
              asset_id,
            }),
          ),
        }
      : null;
  if (sourceRevision) {
    effects.syncSavedPostRevision({
      id: sourceRevision.id,
      revision: sourceRevision.revision,
      updated_at: sourceRevision.updated_at,
    });
  }
  await effects.refreshWorkspace();
  if (!succeeded) {
    effects.markDirty();
    effects.setErrorMessage(
      t(
        "Some profiles could not be completed. Completed profiles are kept; retry to finish the remaining work.",
      ),
    );
    return false;
  }
  effects.clearRecovery();
  if (sourceRevision) effects.adoptSavedPost(sourceRevision);
  effects.markClean(
    anchor?.updatedAt ??
      effects.copiesRef.current.get(request.selectedProfileIds[0])?.updatedAt ??
      null,
  );
  toast(mode === "draft" ? t("Drafts saved") : t("Posts queued"), {
    variant: "success",
    description: t("Saved one independent Post per selected Brand Profile."),
  });
  if (mode !== "draft") {
    effects.setProgress(() => []);
    effects.releaseComposition();
    effects.onPostSuccess?.();
  }
  return true;
}

function announceScheduled(type: PublishMode, count: number, t: Translate): void {
  toast(
    type === "queue"
      ? t("Post added to Queue")
      : type === "now"
        ? t("Publication queued")
        : t("Post scheduled"),
    {
      variant: "success",
      description:
        type === "now"
          ? t("Distribution to {count} channel(s) has been queued.", { count })
          : t("Distribution to {count} channel(s) is scheduled.", { count }),
    },
  );
}

export async function submitSinglePost(
  request: SubmitRequest,
  effects: SubmitEffects,
): Promise<boolean> {
  const { type, brandProfileId, postId } = request;
  const { t } = effects;
  const input: CreatePostInput = {
    attachment_ids: assetIdsOf(request.attachments),
    brand_profile_id: brandProfileId,
    default_text: request.sharedContent,
    targets: request.buildTargets(),
  };
  const saved = postId
    ? await effects.update({
        id: postId,
        input: {
          ...input,
          ...(request.expectedRevision === null
            ? {}
            : { expected_revision: request.expectedRevision }),
        } satisfies UpdatePostInput,
      })
    : await effects.create(input);
  effects.adoptSavedPost(saved);

  if (type === "draft") {
    effects.clearRecovery();
    await effects.refreshWorkspace();
    toast(t("Draft saved"), {
      variant: "success",
      description: t("Your post text, attachments, and channel settings are stored."),
    });
    return true;
  }

  const count = request.profileIdByChannelId.size;
  await effects.schedule({
    id: saved.id,
    input: {
      brand_profile_id: brandProfileId,
      ...(type === "queue"
        ? { queue_id: request.queueId }
        : { scheduled_at: type === "schedule" ? request.scheduledAt() : null }),
      targets: request.buildTargets("publication"),
    },
  });
  effects.clearRecovery();
  effects.releaseComposition();
  announceScheduled(type, count, t);
  await effects.refreshWorkspace();
  effects.onPostSuccess?.();
  return true;
}
