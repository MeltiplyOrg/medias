import React from "react";
import { StandalonePage } from "@medias/ui/standalone-page";

import { AppAuthProvider, useMediasAuth } from "./auth-provider";
import { ImpersonationBanner } from "./impersonation-banner";
import { DeferredWorkspaceSkeleton } from "@/components/layout/deferred-workspace-skeleton";
import { useI18n } from "@/lib/i18n";

export interface AuthBoundaryProps {
  children: React.ReactNode;
  standalone?: boolean;
}

function AuthBoundaryContent({ children, standalone }: AuthBoundaryProps): React.ReactElement {
  const { impersonating, isLoaded, user } = useMediasAuth();
  const { t } = useI18n();

  if (!isLoaded) {
    if (!standalone) return <DeferredWorkspaceSkeleton />;
    return (
      <StandalonePage>
        <span role="status" className="sr-only">
          {t("Loading Medias…")}
        </span>
      </StandalonePage>
    );
  }

  if (!impersonating || !user) return <>{children}</>;

  return (
    <div className="flex h-dvh flex-col">
      <ImpersonationBanner email={user.email} />
      <div className="min-h-0 flex-1 overflow-auto *:h-full">{children}</div>
    </div>
  );
}

export function AuthBoundary(props: AuthBoundaryProps): React.ReactElement {
  return (
    <AppAuthProvider>
      <AuthBoundaryContent {...props} />
    </AppAuthProvider>
  );
}
