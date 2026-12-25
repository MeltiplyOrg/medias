import { useMemo, useState } from "react";
import { usePost, usePostsById } from "@/lib/queries";
import type { useSessionScope } from "@/hooks/use-session-scope";
import type { PlatformAccount } from "@/types";
import { toPostRow } from "./post-row";
import type { PostRow } from "./types";

export function useCompletePost(
  scope: ReturnType<typeof useSessionScope>,
  row: PostRow | null,
  integrationById: Map<string, PlatformAccount>,
): PostRow | null {
  const partial = row !== null && row.post === undefined;
  const { data } = usePost(scope, row?.id ?? "", partial);
  return useMemo(
    () => (row && partial && data ? { ...toPostRow(data, integrationById), date: row.date } : row),
    [row, partial, data, integrationById],
  );
}

export function useDayArt(
  scope: ReturnType<typeof useSessionScope>,
  integrationById: Map<string, PlatformAccount>,
) {
  const [shownIds, showDayPosts] = useState<readonly string[]>([]);
  const fetched = usePostsById(scope, shownIds);
  const dayArt = useMemo(
    () => new Map(fetched.map((post) => [post.id, toPostRow(post, integrationById)])),
    [fetched, integrationById],
  );
  return { dayArt, showDayPosts };
}
