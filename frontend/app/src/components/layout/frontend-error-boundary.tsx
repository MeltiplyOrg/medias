import { Component, type ReactNode } from "react";
import { lazyRouteComponent } from "@tanstack/react-router";

import { Button } from "@medias/ui/button";
import { StandalonePage, StandalonePanel } from "@medias/ui/standalone-page";

import { reportFrontendError } from "@/lib/frontend-telemetry";
import { useI18n } from "@/lib/i18n";

type FrontendErrorBoundaryProps = {
  children: ReactNode;
};

type FrontendErrorBoundaryState = {
  hasError: boolean;
};

export function FrontendErrorFallback(): React.ReactElement {
  const { t } = useI18n();

  return (
    <StandalonePage>
      <StandalonePanel role="alert" title={t("An error has occurred.")}>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button type="button" size="lg" onClick={() => window.location.reload()}>
            {t("Reload workspace")}
          </Button>
          <Button asChild variant="outline" size="lg">
            <a href="/">{t("Return to overview")}</a>
          </Button>
        </div>
      </StandalonePanel>
    </StandalonePage>
  );
}

export const RouteErrorFallback = lazyRouteComponent(() => import("./route-error"));

export class FrontendErrorBoundary extends Component<
  FrontendErrorBoundaryProps,
  FrontendErrorBoundaryState
> {
  state: FrontendErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): FrontendErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    reportFrontendError(error, "react-render");
  }

  render(): ReactNode {
    return this.state.hasError ? <FrontendErrorFallback /> : this.props.children;
  }
}
