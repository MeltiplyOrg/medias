import React, { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { LayoutGrid } from "lucide-react";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { Empty, EmptyIcon, EmptyTitle, EmptyDescription } from "@medias/ui/empty";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { brandProfileColorClass } from "@/types";
import { PostCard } from "./post-card";
import { useSmoothScrollContainer } from "@/components/layout/smooth-scroll";
import type { BrandProfile, PostRow, PostSelectionProps } from "./types";
import { PostGridSample } from "./post-grid-sample";

export interface PostGridCardViewProps extends PostSelectionProps {
  posts: PostRow[];
  isLoading: boolean;
  gridColumnClass: string;
  page: number;
  footer: React.ReactNode;
  brandProfiles: BrandProfile[];
  canMutate: boolean;
  canDelete: (post: PostRow) => boolean;
  onEdit: (postId: string) => void;
  onDelete: (postId: string) => void;
  onViewDetails: (postId: string) => void;
}

const GRID_VIEWPORT_CLASS = "min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-3.5 sm:px-6";

export const PostGridCardView = React.memo(function PostGridCardView({
  posts,
  isLoading,
  gridColumnClass,
  page,
  footer,
  brandProfiles,
  canMutate,
  canDelete,
  onEdit,
  onDelete,
  onViewDetails,
  selectedIds,
  onToggleSelection,
  onSetSelection,
  selectionDisabled,
  canSelect,
}: PostGridCardViewProps) {
  const { t } = useI18n();
  const scrollRef = useSmoothScrollContainer();
  const viewportRef = useRef<HTMLDivElement>(null);
  const attachViewport = useCallback(
    (node: HTMLDivElement | null) => {
      viewportRef.current = node;
      scrollRef(node);
    },
    [scrollRef],
  );
  useLayoutEffect(() => {
    if (viewportRef.current) viewportRef.current.scrollTop = 0;
  }, [page]);
  const profiles = useMemo(
    () => new Map(brandProfiles.map((profile) => [profile.id, profile])),
    [brandProfiles],
  );
  const anchorRef = useRef<string | null>(null);
  const toggleSelection = useCallback(
    (postId: string, extendRange?: boolean) => {
      const anchor = anchorRef.current;
      anchorRef.current = postId;
      const ids = posts.map((post) => post.id);
      const from = anchor === null ? -1 : ids.indexOf(anchor);
      const to = ids.indexOf(postId);
      if (extendRange && from >= 0 && to >= 0) {
        onSetSelection(ids.slice(Math.min(from, to), Math.max(from, to) + 1), true);
        return;
      }
      onToggleSelection(postId);
    },
    [posts, onSetSelection, onToggleSelection],
  );
  if (isLoading)
    return (
      <div className={cn(GRID_VIEWPORT_CLASS, "overflow-hidden")}>
        <MeasuredSkeleton
          label={t("Loading posts…")}
          sample={
            <PostGridSample
              gridColumnClass={gridColumnClass}
              onToggleSelection={onToggleSelection}
              onViewDetails={onViewDetails}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          }
        />
      </div>
    );
  if (posts.length === 0)
    return (
      <div ref={attachViewport} className={GRID_VIEWPORT_CLASS}>
        <Empty className="m-auto border-0">
          <EmptyIcon>
            <LayoutGrid className="size-5" />
          </EmptyIcon>
          <EmptyTitle>{t("No posts match filters")}</EmptyTitle>
          <EmptyDescription>
            {t("Try adjusting your search query, status, or date range filters.")}
          </EmptyDescription>
        </Empty>
        {footer}
      </div>
    );
  return (
    <div ref={attachViewport} className={cn(GRID_VIEWPORT_CLASS, selectedIds.size > 0 && "pb-32")}>
      <div className={cn("grid gap-3", gridColumnClass)}>
        {posts.map((post) => {
          const profile = profiles.get(post.brandProfileId);
          return (
            <PostCard
              key={post.id}
              post={post}
              postId={post.id}
              profileName={profile?.name ?? t("Unknown profile")}
              profileColorClass={profile ? brandProfileColorClass(profile.color) : "bg-line"}
              selected={selectedIds.has(post.id)}
              selecting={selectedIds.size > 0}
              selectionDisabled={selectionDisabled || !(canSelect?.(post) ?? true)}
              onToggleSelection={toggleSelection}
              canMutate={canMutate}
              canDelete={canDelete(post)}
              onViewDetails={onViewDetails}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          );
        })}
      </div>
      {footer}
    </div>
  );
});
