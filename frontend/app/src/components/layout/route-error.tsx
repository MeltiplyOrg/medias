import { useContext, useEffect } from "react";

import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@medias/ui/button";
import { StandalonePage, StandalonePanel } from "@medias/ui/standalone-page";

import { reportFrontendError } from "@/lib/frontend-telemetry";
import { TranslationContext } from "@/lib/translation-context";

export default function RouteErrorFallback({
  error,
  reset,
}: ErrorComponentProps): React.ReactElement {
  const t = useContext(TranslationContext);
  const router = useRouter();

  useEffect(() => {
    reportFrontendError(error, "route-error");
  }, [error]);

  return (
    <StandalonePage className="min-h-full flex-1 bg-surface">
      <StandalonePanel brand={false} size="md" role="alert" title={t("An error has occurred.")}>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            type="button"
            size="lg"
            onClick={() => {
              reset();
              void router.invalidate();
            }}
          >
            {t("Try again")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => window.location.reload()}
          >
            {t("Reload workspace")}
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link to="/">{t("Return to overview")}</Link>
          </Button>
        </div>
      </StandalonePanel>
    </StandalonePage>
  );
}
