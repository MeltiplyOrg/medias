import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

import { RouteErrorFallback as errorComponent } from "@/components/layout/frontend-error-boundary";

const ApiKeysPage = lazyRouteComponent(() => import("@/app/(dashboard)/api-keys/page"));

export const Route = createFileRoute("/_authenticated/api-keys")({
  errorComponent,
  component: ApiKeysPage,
});
