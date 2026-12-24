import { useMemo } from "react";
import { Edit3, Trash2, Ban } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@medias/ui/tooltip";
import { useLatchedValue } from "@medias/ui/use-latched-value";
import { useI18n } from "@/lib/i18n";
import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { PostDetailBody } from "./post-detail-body";
import { formatPostDate, resolveCancellableDistributionIds } from "./posts-helpers";
import type { PostDestructiveRequest, PostRow } from "./types";
import type { PostDetailDrawerSurface } from "./posts-drawer";

export interface PostDetailSurfaceProps {
  post: PostRow | null;
  canMutate: boolean;
  canDelete: boolean;
  onClose: () => void;
  onEdit?: (postId: string) => void;
  onRequestDelete?: (request: PostDestructiveRequest) => void;
  extraActions?: React.ReactNode;
}

export function usePostDetailSurface({
  post: livePost,
  canMutate,
  canDelete,
  onClose,
  onEdit,
  onRequestDelete,
  extraActions,
}: PostDetailSurfaceProps): PostDetailDrawerSurface | null {
  const { t, language } = useI18n();
  const timeZone = usePublishingTimeZone();
  const post = useLatchedValue(livePost);

  const surface = useMemo(() => {
    if (!post) return null;

    const dateLabel = formatPostDate(post.date, timeZone, language);
    const isDraft = post.post?.status === "draft";
    const cancellableIds = resolveCancellableDistributionIds(post);
    const editable = Boolean(isDraft || cancellableIds.length > 0);
    return {
      open: livePost !== null,
      contentKey: `post:${post.id}`,
      date: post.date,
      title: post.post?.title || t("Post details"),
      description: dateLabel
        ? t("Channels: {count} · {date}", { count: post.channels.length, date: dateLabel })
        : t("Channels: {count}", { count: post.channels.length }),
      actions: (
        <>
          {canMutate && editable && onEdit && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 text-(length:--font-size-control)"
              aria-label={t("Edit post")}
              onClick={() => onEdit(post.id)}
            >
              <Edit3 className="size-3.5" />
              <span className="hidden sm:inline">{t("Edit post")}</span>
            </Button>
          )}
          {canMutate && cancellableIds.length > 0 && onRequestDelete && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 text-(length:--font-size-control)"
              aria-label={t("Cancel all pending")}
              onClick={() =>
                onRequestDelete({
                  kind: "cancel-channels",
                  postId: post.id,
                  brandProfileId: post.brandProfileId,
                  distributionIds: cancellableIds,
                })
              }
            >
              <Ban className="size-3.5" />
              <span className="hidden sm:inline">{t("Cancel all pending")}</span>
            </Button>
          )}
          {canDelete && onRequestDelete && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-ink-3 hover:text-red"
                  aria-label={isDraft ? t("Delete draft") : t("Delete post")}
                  onClick={() =>
                    onRequestDelete({
                      kind: "delete-post",
                      postId: post.id,
                      brandProfileId: post.brandProfileId,
                      distributionIds: [],
                    })
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{isDraft ? t("Delete draft") : t("Delete post")}</TooltipContent>
            </Tooltip>
          )}
          {extraActions}
        </>
      ),
      onClose,
      body: (
        <PostDetailBody
          post={post}
          canMutate={canMutate}
          onCancelChannel={(ids) =>
            onRequestDelete?.({
              kind: "cancel-channels",
              postId: post.id,
              brandProfileId: post.brandProfileId,
              distributionIds: ids,
            })
          }
        />
      ),
    };
  }, [
    post,
    livePost,
    canMutate,
    canDelete,
    onClose,
    onEdit,
    onRequestDelete,
    extraActions,
    language,
    t,
    timeZone,
  ]);

  return surface;
}
