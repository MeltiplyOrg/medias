import type React from "react";
import { Navigate } from "@tanstack/react-router";

import { useMediasAuth } from "./auth-provider";
import { WorkspaceLoadingSkeleton } from "@/components/layout/workspace-loading-skeleton";

export function RequireAuth({ children }: { children: React.ReactNode }): React.ReactElement {
  const { isLoaded, isSignedIn } = useMediasAuth();
  if (!isLoaded) {
    return <WorkspaceLoadingSkeleton />;
  }
  return isSignedIn ? <>{children}</> : <Navigate to="/sign-in" replace />;
}
