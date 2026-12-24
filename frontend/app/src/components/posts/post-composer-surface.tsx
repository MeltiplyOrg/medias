import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type * as ComposerModule from "@/components/composer/composer";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { IslandPreview } from "@/components/composer/island-preview";
import type { WorkspaceView } from "@/lib/navigation";
import { useI18n } from "@/lib/i18n";
import { reportFrontendError } from "@/lib/frontend-telemetry";
import type { PostDrawerSurface } from "./posts-drawer";
import { ComposerSample } from "./composer-sample";

let loadedComposer: typeof ComposerModule.Composer | null = null;

async function loadComposer() {
  const { Composer } = await import("@/components/composer/composer");
  loadedComposer = Composer;
  return { default: Composer };
}

const LazyComposer = lazy(loadComposer);

function ComposerSlot(props: React.ComponentProps<typeof ComposerModule.Composer>) {
  const [Composer] = useState(() => loadedComposer ?? LazyComposer);
  return <Composer {...props} />;
}

async function preloadComposer() {
  try {
    await loadComposer();
  } catch (error) {
    reportFrontendError(error, "composer-preload");
  }
}

function usePreloadedComposer() {
  useEffect(() => {
    const preload = () => void preloadComposer();
    if (!("requestIdleCallback" in window)) {
      const timer = setTimeout(preload, 1_000);
      return () => clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(preload);
    return () => window.cancelIdleCallback(idle);
  }, []);
}

export interface PostComposerSurfaceProps {
  open: boolean;
  initialPostId?: string;
  initialDate?: Date;
  initialQueue?: ComposerModule.ComposerQueueSeed;
  sessionKey: number;
  onClose: () => void;
  onPostSuccess?: () => void;
  onNavigate?: (view: WorkspaceView, options?: { search?: string }) => void;
}

export function usePostComposerSurface({
  open,
  initialPostId,
  initialDate,
  initialQueue,
  sessionKey,
  onClose,
  onPostSuccess,
  onNavigate,
}: PostComposerSurfaceProps): PostDrawerSurface {
  const { t } = useI18n();
  usePreloadedComposer();

  return useMemo(
    () => ({
      open,
      contentKey: `composer:${sessionKey}:${initialPostId ?? "new"}`,
      title: initialPostId ? t("Edit post") : t("New Post"),
      wide: true,
      onClose,
      body: (
        <Suspense
          fallback={
            <>
              <MeasuredSkeleton
                layout="fill"
                label={t("Loading posts…")}
                sample={<ComposerSample />}
              />
              <IslandPreview drafts={[]} sharedContent="" attachments={[]} />
            </>
          }
        >
          <ComposerSlot
            key={sessionKey}
            initialPostId={initialPostId}
            initialDate={initialDate}
            initialQueue={initialQueue}
            onPostSuccess={onPostSuccess}
            onNavigate={onNavigate}
          />
        </Suspense>
      ),
    }),
    [
      open,
      initialPostId,
      initialDate,
      initialQueue,
      sessionKey,
      onClose,
      onPostSuccess,
      onNavigate,
      t,
    ],
  );
}
