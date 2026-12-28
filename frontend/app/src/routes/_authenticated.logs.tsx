import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

import { RouteErrorFallback as errorComponent } from "@/components/layout/frontend-error-boundary";

const LogsPage = lazyRouteComponent(() => import("@/app/(dashboard)/logs/page"));

export const Route = createFileRoute("/_authenticated/logs")({
  errorComponent,
  component: LogsPage,
});
