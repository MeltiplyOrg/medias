import type React from "react";
import { Navigate } from "@tanstack/react-router";

import { useMediasAuth } from "./auth-provider";
import { DeferredWorkspaceSkeleton } from "@/components/layout/deferred-workspace-skeleton";

export function RequireAuth({ children }: { children: React.ReactNode }): React.ReactElement {
  const { isLoaded, isSignedIn } = useMediasAuth();
  if (!isLoaded) {
    return <DeferredWorkspaceSkeleton />;
  }
  return isSignedIn ? <>{children}</> : <Navigate to="/sign-in" replace />;
}
