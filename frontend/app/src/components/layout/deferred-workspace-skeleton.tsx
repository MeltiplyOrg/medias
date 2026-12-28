import { lazy, Suspense, useContext, useEffect, useState } from "react";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";

import { InsideShellContext } from "@/components/layout/shell-context";
import { WorkspaceBootSkeleton } from "@/components/layout/workspace-boot-skeleton";
import { useI18n } from "@/lib/i18n";

const WorkspaceLoadingSkeleton = lazy(async () => {
  const { WorkspaceLoadingSkeleton } =
    await import("@/components/layout/workspace-loading-skeleton");
  return { default: WorkspaceLoadingSkeleton };
});

const DETAILED_SKELETON_DELAY_MS = 400;

let slowLoadSeen = false;

function PageSample() {
  return (
    <div className="space-y-1.5 px-4 pt-4 sm:px-6">
      {Array.from({ length: 6 }, (_, index) => (
        <span key={index} className="block h-11 rounded-control bg-muted" />
      ))}
    </div>
  );
}

function PageSkeleton() {
  const { t } = useI18n();
  return <MeasuredSkeleton label={t("Loading…")} sample={<PageSample />} />;
}

export function DeferredWorkspaceSkeleton(): React.ReactElement {
  return useContext(InsideShellContext) ? <PageSkeleton /> : <FullScreenSkeleton />;
}

function FullScreenSkeleton(): React.ReactElement {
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
