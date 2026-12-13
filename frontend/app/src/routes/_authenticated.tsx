import { createFileRoute } from "@tanstack/react-router";

import { RouteErrorFallback as errorComponent } from "@/components/layout/frontend-error-boundary";
import { ApiError } from "@/lib/api-error";
import { ensureFreshAuthSession } from "@/lib/auth-session";
import { hasAuthJwt } from "@/lib/auth-token";
import { reportFrontendError } from "@/lib/frontend-telemetry";
import { postsDraftParam } from "@/lib/posts-search";
import { redirectToSignIn } from "@/lib/redirects";
import { AuthenticatedShell } from "@/app/authenticated-shell";

const workspaceScope = { isSignedIn: true, workspaceId: null, brandProfileId: null } as const;

function reportCurrentUserPrefetchError(error: Error): void {
  // ApiError already reports itself; record anything else (e.g. a network failure).
  if (!(error instanceof ApiError)) {
    reportFrontendError(error, "authenticated-current-user-prefetch");
  }
}

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ context, location }) => {
    const sessionPromise = ensureFreshAuthSession(context.queryClient);
    const {
      brandProfilesQueryOptions,
      currentUserQueryOptions,
      platformsQueryOptions,
      postsInfiniteQueryOptions,
    } = await import("@/lib/queries");
    let postsPrefetchStarted = false;
    const prefetchPosts = () => {
      if (postsPrefetchStarted || location.pathname !== "/posts") return;
      postsPrefetchStarted = true;
      const status = postsDraftParam(location.search);
      void context.queryClient.prefetchInfiniteQuery(
        postsInfiniteQueryOptions(workspaceScope, status ? { status } : {}),
      );
    };
    if (hasAuthJwt()) {
      const currentUserPromise = context.queryClient.ensureQueryData(
        currentUserQueryOptions(workspaceScope),
      );
      void currentUserPromise.catch(reportCurrentUserPrefetchError);
      prefetchPosts();
    }
    const session = await sessionPromise;
    if (!session?.user) {
      redirectToSignIn(`${location.pathname}${location.searchStr}${location.hash}`);
    }
    void context.queryClient.prefetchQuery(brandProfilesQueryOptions(workspaceScope));
    void context.queryClient.prefetchQuery(
      platformsQueryOptions(workspaceScope, { brandProfileId: null }),
    );
    prefetchPosts();
  },
  loader: async ({ context }) => {
    const {
      currentUserQueryOptions,
      myWorkspacesQueryOptions,
      onboardingQueryOptions,
      publishingPreferencesQueryOptions,
    } = await import("@/lib/queries");
    const currentUser = await context.queryClient.ensureQueryData(
      currentUserQueryOptions(workspaceScope),
    );
    void context.queryClient.prefetchQuery(myWorkspacesQueryOptions(workspaceScope));
    void context.queryClient.prefetchQuery(publishingPreferencesQueryOptions(workspaceScope));
    if (currentUser.is_installation_owner) {
      void context.queryClient.prefetchQuery(onboardingQueryOptions(workspaceScope));
    }
  },
  errorComponent,
  component: AuthenticatedShell,
});
