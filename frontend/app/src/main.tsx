import { lazy, StrictMode, Suspense, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createRouter, RouterProvider } from "@tanstack/react-router";

import {
  FrontendErrorBoundary,
  FrontendErrorFallback,
} from "@/components/layout/frontend-error-boundary";
import { SmoothScroll } from "@/components/layout/smooth-scroll";
import { DeferredWorkspaceSkeleton } from "@/components/layout/deferred-workspace-skeleton";
import { WorkspaceBootSkeleton } from "@/components/layout/workspace-boot-skeleton";
import { I18nProvider, preloadStoredLanguage } from "@/lib/i18n";
import { ThemeProvider } from "@/lib/theme";
import { isDevMode, isUiPreview } from "@/lib/env";
import { installFrontendErrorLogging } from "@/lib/frontend-telemetry";
import { isStageFrame } from "@/lib/stage-frame";
import { createAppQueryClient } from "@/app/query-client";
import { AppQueryProvider } from "@/app/query-provider";
import { routeTree } from "@/routeTree.gen";
import favicon from "@medias/ui/favicon.svg?url";

const CookieNotice = lazy(async () => {
  const { LocalizedCookieNotice } = await import("@/components/layout/localized-cookie-notice");
  return { default: LocalizedCookieNotice };
});

const DevBox = isDevMode()
  ? lazy(async () => {
      const { DevBox } = await import("@/components/devbox/dev-box");
      return { default: DevBox };
    })
  : null;

const queryClient = createAppQueryClient();

const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultErrorComponent: FrontendErrorFallback,
  defaultPendingComponent: DeferredWorkspaceSkeleton,
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

async function bootstrap(): Promise<void> {
  let previewControls: ReactNode = null;
  const staged = isStageFrame();
  if (staged) {
    const { startStage } = await import("./preview/embed");
    await startStage(() => ({
      refresh: () => void queryClient.invalidateQueries(),
      open: (href) => void router.navigate({ href, replace: true }),
    }));
  } else if (isUiPreview()) {
    const [{ startPreview }, { PreviewControls }] = await Promise.all([
      import("./preview/browser"),
      import("./preview/controls"),
    ]);
    await startPreview();
    previewControls = <PreviewControls />;
  }
  const root = document.getElementById("root");
  if (!root) throw new Error("Medias root element is missing.");

  if (!staged) installFrontendErrorLogging();

  await preloadStoredLanguage().catch(() => undefined);

  createRoot(root).render(
    <StrictMode>
      <link rel="icon" type="image/svg+xml" href={favicon} />
      <ThemeProvider>
        <I18nProvider loadingFallback={<WorkspaceBootSkeleton />}>
          <FrontendErrorBoundary>
            {!staged && (
              <>
                <SmoothScroll />
                <Suspense fallback={null}>
                  <CookieNotice policyUrl="https://meltiply.com/medias/docs/cookies" />
                </Suspense>
              </>
            )}
            <AppQueryProvider client={queryClient}>
              <Suspense fallback={<WorkspaceBootSkeleton />}>
                <RouterProvider router={router} context={{ queryClient }} />
              </Suspense>
            </AppQueryProvider>
            {DevBox && !staged && (
              <Suspense fallback={null}>
                <DevBox previewControls={previewControls} />
              </Suspense>
            )}
          </FrontendErrorBoundary>
        </I18nProvider>
      </ThemeProvider>
    </StrictMode>,
  );
}

void bootstrap().catch((error: unknown) => {
  console.error("Frontend bootstrap failed", error);
  const root = document.getElementById("root");
  if (root) root.textContent = "The application could not start. Reload to try again.";
});
