import { createFileRoute } from "@tanstack/react-router";

import { RouteErrorFallback as errorComponent } from "@/components/layout/frontend-error-boundary";

import WelcomeRoute from "@/app/welcome-route";

export const Route = createFileRoute("/welcome")({
  errorComponent,
  component: WelcomeRoute,
});
