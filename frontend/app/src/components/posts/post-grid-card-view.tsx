import React, {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { CreateSlot } from "@medias/ui/create-slot";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { GRID_VIEWPORT_CLASS } from "./post-view-options";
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
  emptyState: React.ReactNode;
  onCreate?: () => void;
  brandProfiles: BrandProfile[];
  canMutate: boolean;
  canDelete: (post: PostRow) => boolean;
  onEdit: (postId: string) => void;
  onDelete: (postId: string) => void;
  onViewDetails: (postId: string) => void;
}

const CARD_BATCH = 12;

function useCardBatches(total: number): number {
  const [mounted, setMounted] = useState(CARD_BATCH);
  useEffect(() => {
    if (mounted >= total) return undefined;
    const frame = requestAnimationFrame(() =>
      startTransition(() => setMounted((count) => count + CARD_BATCH)),
    );
    return () => cancelAnimationFrame(frame);
  }, [mounted, total]);
  return mounted;
}

export const PostGridCardView = React.memo(function PostGridCardView({
  posts,
  isLoading,
  gridColumnClass,
  page,
  footer,
  emptyState,
  onCreate,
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
  const shownPageRef = useRef(page);
  useLayoutEffect(() => {
    if (shownPageRef.current === page) return;
    shownPageRef.current = page;
    if (viewportRef.current) viewportRef.current.scrollTop = 0;
  }, [page]);
  const profiles = useMemo(
    () => new Map(brandProfiles.map((profile) => [profile.id, profile])),
    [brandProfiles],
  );
  const mounted = useCardBatches(posts.length);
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
          sample={<PostGridSample gridColumnClass={gridColumnClass} />}
        />
      </div>
    );
  if (posts.length === 0 && !onCreate)
    return (
      <div ref={attachViewport} className={GRID_VIEWPORT_CLASS}>
        {emptyState}
        {footer}
      </div>
    );
  return (
    <div ref={attachViewport} className={GRID_VIEWPORT_CLASS}>
      {posts.length === 0 && emptyState}
      <div className={cn("grid gap-3", gridColumnClass)}>
        {posts.slice(0, mounted).map((post, index) => {
          const profile = profiles.get(post.brandProfileId);
          return (
            <PostCard
              key={post.id}
              post={post}
              postId={post.id}
              belowFirstScreen={index >= CARD_BATCH}
              profileName={profile?.name ?? t("Unknown profile")}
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
        {onCreate && mounted >= posts.length && (
          <CreateSlot
            layout="tile"
            className="min-h-80"
            label={t("Create new post")}
            onClick={onCreate}
          />
        )}
      </div>
      {footer}
    </div>
  );
});
