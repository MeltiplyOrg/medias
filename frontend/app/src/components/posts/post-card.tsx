import React from "react";
import {
  Edit3,
  Eye,
  FileText,
  Heart,
  Images,
  MessageCircle,
  MoreHorizontal,
  Play,
  Share2,
  Trash2,
} from "lucide-react";
import { AvatarGenerated } from "@medias/ui/avatar";
import { Button } from "@medias/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import { SelectionCheckbox } from "@medias/ui/input";
import { Card, CardFooter } from "@medias/ui/card";
import { cn } from "@medias/ui/utils";
import { useInView } from "@medias/ui/use-in-view";
import { MediaPreview } from "@/components/media/media-preview";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { postDateFormatters } from "@/lib/format";
import {
  formatAnalyticsCompact,
  formatAnalyticsInteger,
} from "@/components/analytics/analytics-helpers";
import { postAnalyticsLabelMap } from "./post-view-options";
import { StatusBadge } from "./status-badge";
import {
  normalizePostStatus,
  resolveRowPreviewAttachment,
  resolveRowProviders,
  rowTitle,
} from "./posts-helpers";
import type { PostRow } from "./types";

const CARD_METRICS = [
  { key: "views", icon: Eye },
  { key: "likes", icon: Heart },
  { key: "comments", icon: MessageCircle },
  { key: "shares", icon: Share2 },
] as const;

interface PostActionsProps {
  postId: string;
  canMutate: boolean;
  canDelete: boolean;
  onEdit: (postId: string) => void;
  onDelete: (postId: string) => void;
}

export interface PostCardProps extends PostActionsProps {
  post: PostRow;
  profileName: string;
  selected: boolean;
  selecting?: boolean;
  selectionDisabled?: boolean;
  belowFirstScreen?: boolean;
  onToggleSelection: (postId: string, extendRange?: boolean) => void;
  onViewDetails: (postId: string) => void;
}

function isShiftEvent(event: Event) {
  return "shiftKey" in event && event.shiftKey === true;
}

function PostCardMenu({
  postId,
  canMutate,
  canDelete,
  onEdit,
  onDelete,
  onViewDetails,
}: PostActionsProps & { onViewDetails: (postId: string) => void }) {
  const { t } = useI18n();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative z-10 size-7 shrink-0 text-ink-3 pointer-coarse:size-11"
          aria-label={t("Post options")}
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onViewDetails(postId)}>
          <Eye className="size-3.5" aria-hidden="true" />
          {t("View details")}
        </DropdownMenuItem>
        {canMutate && (
          <DropdownMenuItem onSelect={() => onEdit(postId)}>
            <Edit3 className="size-3.5" aria-hidden="true" />
            {t("Edit post")}
          </DropdownMenuItem>
        )}
        {canDelete && (
          <DropdownMenuItem className="text-red" onSelect={() => onDelete(postId)}>
            <Trash2 className="size-3.5" aria-hidden="true" />
            {t("Delete post")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CardThumbnail({
  preview,
  attachments,
}: {
  preview: NonNullable<ReturnType<typeof resolveRowPreviewAttachment>>;
  attachments: number;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  return (
    <div
      ref={ref}
      data-post-media=""
      className="relative mx-2 mt-auto flex aspect-4/3 items-center justify-center overflow-hidden rounded-card bg-inset"
    >
      <MediaPreview
        assetId={preview.asset_id}
        assetType={preview.asset.asset_type}
        enabled={preview.asset.status === "ready"}
        deferred={!inView}
        alt=""
        className="size-full object-cover"
        empty={<FileText className="size-8 text-ink-3" />}
      />
      {preview.asset.asset_type === "video" && (
        <span className="absolute flex size-11 items-center justify-center rounded-full bg-ink text-ink-inverse">
          <Play className="size-5" aria-hidden="true" />
        </span>
      )}
      {attachments > 1 && (
        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-chip bg-ink px-1.5 py-0.5 text-(length:--font-size-micro) tabular-nums text-ink-inverse">
          <Images className="size-3" aria-hidden="true" />
          {attachments}
        </span>
      )}
    </div>
  );
}

export const PostCard = React.memo(function PostCard({
  post,
  postId,
  profileName,
  selected,
  selecting = false,
  selectionDisabled,
  belowFirstScreen,
  onToggleSelection,
  ...actions
}: PostCardProps) {
  const { t, language } = useI18n();
  const timeZone = usePublishingTimeZone();
  const formats = postDateFormatters(language, timeZone);
  const date = new Date(post.date);
  const providers = resolveRowProviders(post);
  const preview = resolveRowPreviewAttachment(post);
  const attachments = post.post?.attachments.length ?? 0;
  const analytics =
    post.post?.status !== "draft" && post.channels.some((channel) => channel.status === "published")
      ? post.post?.analytics
      : null;
  const labels = postAnalyticsLabelMap(t);
  return (
    <Card
      role="article"
      className={cn(
        "group/card relative flex min-w-0 cursor-pointer flex-col overflow-hidden border-line hover:border-line-strong data-[selected=true]:border-accent data-[selected=true]:bg-accent-tint",
        belowFirstScreen && "content-on-screen",
      )}
      data-selected={selected || undefined}
    >
      <div className="flex min-w-0 items-center gap-2 py-2 pl-3 pr-2">
        <AvatarGenerated seed={profileName} className="size-8 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1">
            <p className="min-w-0 flex-1 truncate text-(length:--font-size-ui) font-semibold leading-tight">
              {profileName}
            </p>
            <PostCardMenu postId={postId} {...actions} />
            {actions.canMutate && (
              <SelectionCheckbox
                className="relative z-10 shrink-0 pointer-coarse:-mr-1"
                inputClassName="size-4"
                label={t("Select post")}
                checked={selected}
                disabled={selectionDisabled}
                onChange={(event) => onToggleSelection(postId, isShiftEvent(event.nativeEvent))}
              />
            )}
          </div>
          <p className="flex min-w-0 items-center gap-1.5 text-(length:--font-size-micro) text-ink-3">
            <StatusBadge status={normalizePostStatus(post)} compact />
            <span aria-hidden="true">·</span>
            <time className="truncate" dateTime={post.date}>
              {formats.day.format(date)}, {formats.time.format(date)}
            </time>
          </p>
        </div>
      </div>
      <Button
        variant="bare"
        data-post-details
        className={cn(
          "h-auto justify-start whitespace-normal px-3 text-left font-normal leading-snug after:absolute after:inset-0 after:z-1 after:rounded-card",
          preview
            ? "min-h-11 items-start rounded-none pb-2 pt-0 text-(length:--font-size-ui)"
            : "mx-2 aspect-4/3 grow items-center rounded-card bg-inset py-4 text-base",
        )}
        onClick={(event) => {
          event.stopPropagation();
          if (selecting && !selectionDisabled) onToggleSelection(postId, event.shiftKey);
          else actions.onViewDetails(postId);
        }}
      >
        <span className={cn("w-full", preview ? "line-clamp-2" : "line-clamp-6")}>
          {rowTitle(post, t)}
        </span>
      </Button>
      {preview && <CardThumbnail preview={preview} attachments={attachments} />}
      <CardFooter className="min-h-10 min-w-0 justify-between gap-3 px-3 py-2 text-(length:--font-size-micro) text-ink-3">
        <span className="flex shrink-0 items-center gap-1.5">
          {providers.length > 0 ? (
            providers.map((provider) => (
              <PlatformIcon key={provider} provider={provider} className="size-4" />
            ))
          ) : (
            <span>{t("No channels")}</span>
          )}
        </span>
        {analytics && (
          <dl aria-label={t("Analytics")} className="flex min-w-0 items-center gap-3">
            {CARD_METRICS.map(({ key, icon: Icon }) => {
              const value = analytics[key];
              const label = labels.get(key);
              const exact =
                value == null ? t("Not measured") : formatAnalyticsInteger(value, language);
              return (
                <div key={key} className="flex items-center gap-1" title={`${label}: ${exact}`}>
                  <dt>
                    <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="sr-only">{label}</span>
                  </dt>
                  <dd className="font-mono tabular-nums">
                    <span aria-hidden="true">
                      {value == null ? "—" : formatAnalyticsCompact(value, language)}
                    </span>
                    <span className="sr-only">{exact}</span>
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </CardFooter>
    </Card>
  );
});
