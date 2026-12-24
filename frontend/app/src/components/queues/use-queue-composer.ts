import { useCallback, useMemo, useState } from "react";
import { usePostComposerSurface } from "@/components/posts/post-composer-surface";
import { useWorkspaceNavigate, type WorkspaceView } from "@/lib/navigation";
import type { PublishingQueue } from "@/types";

export function useQueueComposer(queue: PublishingQueue) {
  const [session, setSession] = useState({ open: false, key: 0 });
  const navigate = useWorkspaceNavigate();
  const close = useCallback(() => setSession((current) => ({ ...current, open: false })), []);
  const openComposer = useCallback(
    () => setSession((current) => ({ open: true, key: current.key + 1 })),
    [],
  );
  const onNavigate = useCallback(
    (view: WorkspaceView, options?: { search?: string }) => {
      if (view === "queues") close();
      else navigate(view, options);
    },
    [close, navigate],
  );
  const initialQueue = useMemo(
    () => ({ id: queue.id, brandProfileId: queue.brand_profile_id }),
    [queue.id, queue.brand_profile_id],
  );
  const surface = usePostComposerSurface({
    open: session.open,
    sessionKey: session.key,
    initialQueue,
    onClose: close,
    onPostSuccess: close,
    onNavigate,
  });
  return { surface, openComposer };
}
