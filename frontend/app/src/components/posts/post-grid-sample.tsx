import { cn } from "@medias/ui/utils";
import { PostCard } from "./post-card";
import { SAMPLE_BRAND_PROFILES, SAMPLE_POST_ROWS } from "./post-sample";

const SAMPLE_CARD_COUNT = 8;
const ignore = () => undefined;

export function PostGridSample({ gridColumnClass }: { gridColumnClass: string }) {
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
            selected={false}
            selectionDisabled
            canMutate={false}
            canDelete={false}
            onToggleSelection={ignore}
            onViewDetails={ignore}
            onEdit={ignore}
            onDelete={ignore}
          />
        ))}
      </div>
    </>
  );
}
