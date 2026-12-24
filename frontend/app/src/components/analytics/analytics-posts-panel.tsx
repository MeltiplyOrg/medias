import { useMemo, useState } from "react";
import { OpenPostButton } from "@/components/posts/open-post-button";
import { usePostDetailSurface } from "@/components/posts/post-detail-surface";
import { toPostRow } from "@/components/posts/post-row";
import { PostsDrawer } from "@/components/posts/posts-drawer";
import { useSessionScope } from "@/hooks/use-session-scope";
import { usePlatforms, usePostsById } from "@/lib/queries";
import { TopPostsTable } from "./top-posts-table";

export function AnalyticsPostsPanel(
  props: Omit<React.ComponentProps<typeof TopPostsTable>, "media" | "onInspect">,
) {
  const scope = useSessionScope();
  const accounts = usePlatforms(scope).data;
  const posts = usePostsById(
    scope,
    props.posts.map((row) => row.post_id),
  );
  const media = useMemo(() => {
    const integrationById = new Map((accounts ?? []).map((account) => [account.id, account]));
    return new Map(posts.map((post) => [post.id, toPostRow(post, integrationById)]));
  }, [accounts, posts]);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const detail = usePostDetailSurface({
    post: inspectedId === null ? null : (media.get(inspectedId) ?? null),
    canMutate: false,
    canDelete: false,
    onClose: () => setInspectedId(null),
    extraActions: inspectedId !== null && <OpenPostButton postId={inspectedId} />,
  });
  return (
    <>
      <TopPostsTable {...props} media={media} onInspect={setInspectedId} />
      <PostsDrawer detail={detail} composer={null} />
    </>
  );
}
