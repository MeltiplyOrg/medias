import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Navigate } from "@tanstack/react-router";
import { QueryClientContext } from "@tanstack/react-query";

import { authClient, type AuthUser } from "@/lib/auth-client";
import {
  authSessionQueryKey,
  authSessionQueryOptions,
  clearAuthSessionPrincipal,
  getAuthSessionSnapshot,
  reconcileAuthSessionPrincipal,
  resetQueryCacheForSession,
  type AuthSessionSnapshot,
} from "@/lib/auth-session";
import { authSessionRefreshedEvent } from "@/lib/runtime-events";
import { exitImpersonation } from "@/lib/impersonation";
import { readFunctionalStorage, writeFunctionalStorage } from "@medias/ui/cookie-consent";
import { WorkspaceLoadingSkeleton } from "@/components/layout/workspace-loading-skeleton";
import { clearSettingsDrafts } from "@/lib/settings-drafts";

export interface MediasAuthContextValue {
  brandProfileId: string | null;
  brandProfileSelectionVersion: number;
  cacheScope: string;
  impersonating: boolean;
  isLoaded: boolean;
  isSignedIn: boolean;
  refreshSession: () => Promise<void>;
  setBrandProfileId: (brandProfileId: string | null) => void;
  setWorkspaceId: (workspaceId: string | null) => void;
  signOut: () => Promise<void>;
  user: AuthUser | null;
  workspaceId: string | null;
}

const MediasAuthContext = createContext<MediasAuthContextValue | null>(null);

// One-shot workspace handoff for SPA transitions that mount a fresh AuthBoundary
// (e.g. invitation acceptance -> /posts) before functional storage consent is granted.
let pendingWorkspaceHandoff: { userId: string; workspaceId: string } | null = null;

export function handoffWorkspaceSelection(userId: string, workspaceId: string): void {
  pendingWorkspaceHandoff = { userId, workspaceId };
}

function consumeWorkspaceHandoff(userId: string): string | null {
  const handoff = pendingWorkspaceHandoff;
  pendingWorkspaceHandoff = null;
  return handoff?.userId === userId ? handoff.workspaceId : null;
}

function selectedWorkspaceStorageKey(userId: string): string {
  return `medias.selected-workspace.${userId}`;
}

function readSelectedWorkspaceId(userId: string): string | null {
  const stored = readFunctionalStorage(selectedWorkspaceStorageKey(userId));
  const handedOff = consumeWorkspaceHandoff(userId);
  return handedOff ?? stored;
}

function persistSelectedWorkspaceId(userId: string, workspaceId: string | null): void {
  writeFunctionalStorage(selectedWorkspaceStorageKey(userId), workspaceId);
}

function selectedBrandProfileStorageKey(userId: string, workspaceId: string | null): string {
  return `medias.selected-brand-profile.${userId}.${workspaceId ?? "personal"}`;
}

function readSelectedBrandProfileId(userId: string, workspaceId: string | null): string | null {
  return readFunctionalStorage(selectedBrandProfileStorageKey(userId, workspaceId));
}

function persistSelectedBrandProfileId(
  userId: string,
  workspaceId: string | null,
  brandProfileId: string | null,
): void {
  writeFunctionalStorage(selectedBrandProfileStorageKey(userId, workspaceId), brandProfileId);
}

function readRestoredSelection(userId: string | null) {
  if (userId === null) return { brandProfileId: null, workspaceId: null };
  const workspaceId = readSelectedWorkspaceId(userId);
  return {
    brandProfileId: readSelectedBrandProfileId(userId, workspaceId),
    workspaceId,
  };
}

export function AppAuthProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspaceId, setWorkspaceIdState] = useState<string | null>(null);
  const [impersonating, setImpersonating] = useState(false);
  const [brandProfileId, setBrandProfileIdState] = useState<string | null>(null);
  const [brandProfileSelectionVersion, setBrandProfileSelectionVersion] = useState(0);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const userIdRef = useRef<string | null>(null);
  const workspaceIdRef = useRef<string | null>(null);
  const latestSessionRead = useRef(0);
  const isMountedRef = useRef(true);
  const queryClient = useContext(QueryClientContext);
  const resetPrivateCache = useCallback(
    (session: AuthSessionSnapshot) => {
      if (!queryClient) return;
      resetQueryCacheForSession(queryClient, session);
    },
    [queryClient],
  );

  const clearSession = useCallback(() => {
    clearSettingsDrafts();
    const trackedPrincipalCleared = queryClient ? clearAuthSessionPrincipal(queryClient) : false;
    if (!trackedPrincipalCleared && userIdRef.current !== null) resetPrivateCache(null);
    pendingWorkspaceHandoff = null;
    userIdRef.current = null;
    workspaceIdRef.current = null;
    if (!isMountedRef.current) return;
    setUser(null);
    setImpersonating(false);
    setWorkspaceIdState(null);
    setBrandProfileIdState(null);
  }, [queryClient, resetPrivateCache]);

  const isCurrentRead = useCallback(
    (read: number) => isMountedRef.current && read === latestSessionRead.current,
    [],
  );

  const resolveSession = useCallback(
    async (forceRefresh = false) => {
      const read = ++latestSessionRead.current;
      try {
        const result = queryClient
          ? forceRefresh
            ? await authClient.getSession()
            : await queryClient.ensureQueryData(authSessionQueryOptions())
          : await authClient.getSession();
        if (!isCurrentRead(read)) return;
        if (queryClient && forceRefresh) queryClient.setQueryData(authSessionQueryKey, result);
        const principalChanged = queryClient
          ? reconcileAuthSessionPrincipal(queryClient, result)
          : false;
        const nextUser = result?.user ?? null;
        const nextUserId = nextUser?.id ?? null;
        if (nextUserId !== userIdRef.current) {
          clearSettingsDrafts();
          if (userIdRef.current !== null) pendingWorkspaceHandoff = null;
          if (!principalChanged && userIdRef.current !== null) resetPrivateCache(result);
          userIdRef.current = nextUserId;
          const restoredSelection = readRestoredSelection(nextUserId);
          workspaceIdRef.current = restoredSelection.workspaceId;
          setWorkspaceIdState(restoredSelection.workspaceId);
          setBrandProfileIdState(restoredSelection.brandProfileId);
        }
        setUser(nextUser);
        setImpersonating(Boolean(result?.session.impersonatedBy));
      } catch {
        if (isCurrentRead(read)) clearSession();
      } finally {
        if (isCurrentRead(read)) setIsLoaded(true);
      }
    },
    [clearSession, isCurrentRead, queryClient, resetPrivateCache],
  );

  const refreshSession = useCallback(() => resolveSession(true), [resolveSession]);

  const setBrandProfileId = useCallback((nextBrandProfileId: string | null) => {
    setBrandProfileIdState(nextBrandProfileId);
    if (userIdRef.current !== null) {
      persistSelectedBrandProfileId(userIdRef.current, workspaceIdRef.current, nextBrandProfileId);
    }
    setBrandProfileSelectionVersion((version) => version + 1);
  }, []);

  const handleSignOut = useCallback(async () => {
    if (impersonating) {
      await exitImpersonation();
      return;
    }
    try {
      await authClient.signOut();
    } finally {
      latestSessionRead.current += 1;
      clearSession();
      queryClient?.setQueryData(authSessionQueryKey, null);
      if (isMountedRef.current) setIsLoaded(true);
    }
  }, [clearSession, impersonating, queryClient]);

  const setWorkspaceId = useCallback(
    (nextWorkspaceId: string | null) => {
      if (workspaceIdRef.current !== nextWorkspaceId && userIdRef.current !== null) {
        resetPrivateCache(queryClient ? getAuthSessionSnapshot(queryClient) : null);
      }
      if (pendingWorkspaceHandoff && pendingWorkspaceHandoff.workspaceId !== nextWorkspaceId) {
        pendingWorkspaceHandoff = null;
      }
      workspaceIdRef.current = nextWorkspaceId;
      setWorkspaceIdState(nextWorkspaceId);
      setBrandProfileIdState(
        userIdRef.current === null
          ? null
          : readSelectedBrandProfileId(userIdRef.current, nextWorkspaceId),
      );
      if (userIdRef.current !== null) {
        persistSelectedWorkspaceId(userIdRef.current, nextWorkspaceId);
      }
    },
    [queryClient, resetPrivateCache],
  );

  useEffect(() => {
    let active = true;
    isMountedRef.current = true;

    queueMicrotask(() => {
      if (active) void resolveSession();
    });

    const onSessionRefreshed = () => {
      if (active) void refreshSession();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && active) {
        void refreshSession();
      }
    };

    const refreshInterval = window.setInterval(
      () => {
        if (active) void refreshSession();
      },
      4 * 60 * 1000,
    );

    window.addEventListener(authSessionRefreshedEvent, onSessionRefreshed);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      isMountedRef.current = false;
      latestSessionRead.current += 1;
      window.clearInterval(refreshInterval);
      window.removeEventListener(authSessionRefreshedEvent, onSessionRefreshed);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refreshSession, resolveSession]);

  const cacheScope = useMemo(
    () => JSON.stringify([user?.id ?? null, workspaceId ?? null]),
    [user?.id, workspaceId],
  );

  const value = useMemo<MediasAuthContextValue>(
    () => ({
      brandProfileId,
      brandProfileSelectionVersion,
      cacheScope,
      impersonating,
      isLoaded,
      isSignedIn: user !== null,
      refreshSession,
      setBrandProfileId,
      setWorkspaceId,
      signOut: handleSignOut,
      user,
      workspaceId,
    }),
    [
      brandProfileId,
      brandProfileSelectionVersion,
      cacheScope,
      handleSignOut,
      impersonating,
      isLoaded,
      refreshSession,
      setBrandProfileId,
      setWorkspaceId,
      user,
      workspaceId,
    ],
  );

  return <MediasAuthContext.Provider value={value}>{children}</MediasAuthContext.Provider>;
}

export function useMediasAuth(): MediasAuthContextValue {
  const context = useContext(MediasAuthContext);
  if (!context) {
    throw new Error("Medias authentication provider is unavailable.");
  }
  return context;
}

export function RequireAuth({ children }: { children: React.ReactNode }): React.ReactElement {
  const { isLoaded, isSignedIn } = useMediasAuth();
  if (!isLoaded) {
    return <WorkspaceLoadingSkeleton />;
  }
  return isSignedIn ? <>{children}</> : <Navigate to="/sign-in" replace />;
}
