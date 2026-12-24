import { createFileRoute } from "@tanstack/react-router";

import { RouteErrorFallback as errorComponent } from "@/components/layout/frontend-error-boundary";
import { sanitizeQueueSearch } from "@/lib/queues-search";

import Page from "@/app/(dashboard)/queues/page";

export const Route = createFileRoute("/_authenticated/queues")({
  validateSearch: sanitizeQueueSearch,
  errorComponent,
  component: Page,
});
