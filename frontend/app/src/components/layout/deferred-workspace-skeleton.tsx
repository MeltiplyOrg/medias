import { lazy, Suspense } from "react";

import { WorkspaceBootSkeleton } from "@/components/layout/workspace-boot-skeleton";

const WorkspaceLoadingSkeleton = lazy(async () => {
  const { WorkspaceLoadingSkeleton } =
    await import("@/components/layout/workspace-loading-skeleton");
  return { default: WorkspaceLoadingSkeleton };
});

export function DeferredWorkspaceSkeleton(): React.ReactElement {
  return (
    <Suspense fallback={<WorkspaceBootSkeleton />}>
      <WorkspaceLoadingSkeleton />
    </Suspense>
  );
}
