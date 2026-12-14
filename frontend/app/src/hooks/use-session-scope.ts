import { useMemo } from "react";

import { useMediasAuth } from "@/components/auth/auth-provider";
import type { SessionScope } from "@/lib/effect";

export function useSessionScope(): SessionScope {
  const { isSignedIn, workspaceId, brandProfileId } = useMediasAuth();
  return useMemo(
    () => ({ isSignedIn, workspaceId, brandProfileId }),
    [isSignedIn, workspaceId, brandProfileId],
  );
}
