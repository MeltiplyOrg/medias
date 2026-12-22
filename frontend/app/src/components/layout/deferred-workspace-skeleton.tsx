import { lazy, Suspense, useEffect, useState } from "react";

import { WorkspaceBootSkeleton } from "@/components/layout/workspace-boot-skeleton";

const WorkspaceLoadingSkeleton = lazy(async () => {
  const { WorkspaceLoadingSkeleton } =
    await import("@/components/layout/workspace-loading-skeleton");
  return { default: WorkspaceLoadingSkeleton };
});

const DETAILED_SKELETON_DELAY_MS = 400;

let slowLoadSeen = false;

export function DeferredWorkspaceSkeleton(): React.ReactElement {
  const [detailed, setDetailed] = useState(slowLoadSeen);

  useEffect(() => {
    if (detailed) return undefined;
    const timer = setTimeout(() => {
      slowLoadSeen = true;
      setDetailed(true);
    }, DETAILED_SKELETON_DELAY_MS);
    return () => clearTimeout(timer);
  }, [detailed]);

  if (!detailed) return <WorkspaceBootSkeleton />;
  return (
    <Suspense fallback={<WorkspaceBootSkeleton />}>
      <WorkspaceLoadingSkeleton />
    </Suspense>
  );
}
