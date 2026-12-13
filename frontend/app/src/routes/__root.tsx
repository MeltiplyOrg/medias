import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { redirectToCanonicalWorkspacePath } from "@/lib/redirects";

export type RouterAppContext = {
  queryClient: QueryClient;
};

export const Route = createRootRouteWithContext<RouterAppContext>()({
  beforeLoad: ({ location }) => {
    redirectToCanonicalWorkspacePath(location.pathname, location.searchStr, location.hash);
  },
  component: Outlet,
});
