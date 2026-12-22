import { cn } from "@medias/ui/utils";
import { brandProfileColorClass } from "@/types";
import { PostCard, type PostCardProps } from "./post-card";
import { SAMPLE_BRAND_PROFILES, SAMPLE_POST_ROWS } from "./post-sample";

const SAMPLE_CARD_COUNT = 8;

export function PostGridSample({
  gridColumnClass,
  ...handlers
}: Pick<PostCardProps, "onToggleSelection" | "onViewDetails" | "onEdit" | "onDelete"> & {
  gridColumnClass: string;
}) {
  const [profile] = SAMPLE_BRAND_PROFILES;
  return (
    <>
      <div className={cn("grid gap-3", gridColumnClass)}>
        {SAMPLE_POST_ROWS.slice(0, SAMPLE_CARD_COUNT).map((post) => (
          <PostCard
            key={post.id}
            post={post}
            postId={post.id}
            profileName={profile.name}
            profileColorClass={brandProfileColorClass(profile.color)}
            selected={false}
            selectionDisabled
            canMutate={false}
            canDelete={false}
            {...handlers}
          />
        ))}
      </div>
    </>
  );
}
