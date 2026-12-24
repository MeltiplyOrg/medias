import { useEffect } from "react";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useQueues, useQueuesByProfile } from "@/lib/queries";

export function useQueueList({
  activeProfileId,
  linkedQueueId,
  resolving,
}: {
  activeProfileId: string | null;
  linkedQueueId: string | undefined;
  resolving: boolean;
}) {
  const scope = useSessionScope();
  const { brandProfiles } = useWorkspace();
  const plans = useQueues(scope, activeProfileId, !resolving);
  const overview = activeProfileId === null && brandProfiles.length > 1;
  const byProfile = useQueuesByProfile(
    scope,
    overview ? brandProfiles.map((profile) => profile.id) : [],
  );
  const groups = overview
    ? byProfile.groups.filter((group) => group.queues.length > 0)
    : [
        {
          brandProfileId: activeProfileId ?? "",
          queues: plans.data?.pages.flatMap((page) => page.items) ?? [],
          truncated: false,
        },
      ];
  const queues = groups.flatMap((group) => group.queues);
  const loading = overview ? byProfile.isPending : plans.isPending;
  const linkedQueueLoaded = queues.some((queue) => queue.id === linkedQueueId);
  const { fetchNextPage, hasNextPage, isError, isFetchingNextPage, isPending } = plans;
  const seeking = linkedQueueId !== undefined && !resolving && !linkedQueueLoaded;
  useEffect(() => {
    if (seeking && hasNextPage && !isFetchingNextPage && !isPending && !isError)
      void fetchNextPage();
  }, [seeking, hasNextPage, isFetchingNextPage, isPending, isError, fetchNextPage]);
  return {
    overview,
    groups,
    queues,
    loading,
    error: overview ? byProfile.error : plans.error,
    retry: () => void (overview ? byProfile.refetch() : plans.refetch()),
    loadMore: !overview && plans.hasNextPage ? () => void plans.fetchNextPage() : undefined,
    loadingMore: plans.isFetchingNextPage,
    missingLinkedQueue:
      seeking && !loading && (overview || (!plans.hasNextPage && plans.data !== undefined)),
  };
}
