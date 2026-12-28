import { useQueryClient } from "@tanstack/react-query";
import { can, errorMessage, isWorkspaceRole } from "@medias/domain";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { UserProfile } from "@/api/types";
import { useMediasAuth } from "@/components/auth/auth-provider";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useBrandProfiles, useCurrentUser, useMyWorkspaces, usePlatforms } from "@/lib/queries";
import type { SessionScope } from "@/lib/effect";
import type {
  BrandProfile,
  MyWorkspace,
  PlatformAccount,
  UserProfile as ContractUserProfile,
} from "@/types";

export interface WorkspaceContextValue {
  user: UserProfile | null;
  brandProfiles: BrandProfile[];
  integrations: PlatformAccount[];
  selectedBrandProfileId: string | null;
  selectedBrandProfile: BrandProfile | null;
  workspaceName: string | null;
  isAdmin: boolean;
  isInstallationOwner: boolean;
  canManageSettings: boolean;
  canWriteContent: boolean;
  canManageConfiguration: boolean;
  canReadLogs: boolean;
  canReadAudit: boolean;
  canManageApiKeys: boolean;
  selectedChannelIds: string[];
  isLoading: boolean;
  channelsPending: boolean;
  error: string | null;
  workspaces: MyWorkspace[];
  selectedWorkspaceId: string | null;
  sessionScope: SessionScope;
  selectWorkspace: (workspaceId: string | null) => void;
  setSelectedBrandProfileId: (id: string | null) => void;
  toggleChannelSelection: (channelId: string) => void;
  setSelectedChannelIds: (ids: string[] | null) => void;
  refreshWorkspace: () => Promise<void>;
  logout: () => Promise<void>;
  selectedPlatforms: string[];
  setSelectedPlatforms: (platforms: string[] | ((prev: string[]) => string[])) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function toSourceUser(profile: ContractUserProfile): UserProfile {
  return {
    id: profile.id,
    email: profile.email,
    name: profile.display_name ?? profile.email,
    avatarUrl: profile.avatar_url,
    orgId: profile.active_organization.id,
    role: profile.active_organization.role,
    isInstallationOwner: profile.is_installation_owner,
  };
}

function channelIsSelectable(account: PlatformAccount): boolean {
  return (
    account.capabilities.publish !== false &&
    !["revoked", "expired", "reconnect_required"].includes(account.connection_status)
  );
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const {
    isLoaded,
    isSignedIn,
    user: authUser,
    brandProfileId: selectedBrandProfileId,
    setBrandProfileId,
    setWorkspaceId,
    signOut,
    impersonating,
  } = useMediasAuth();
  const scope = useSessionScope();
  const { workspaceId } = scope;
  const queryClient = useQueryClient();

  const userQuery = useCurrentUser(scope);
  const brandProfilesQuery = useBrandProfiles(scope);
  const platformsQuery = usePlatforms(scope, { brandProfileId: null });
  const myWorkspacesQuery = useMyWorkspaces(scope);

  useEffect(() => {
    if (workspaceId === null || myWorkspacesQuery.data === undefined) return;
    if (!myWorkspacesQuery.data.some((workspace) => workspace.id === workspaceId)) {
      setWorkspaceId(null);
    }
  }, [myWorkspacesQuery.data, setWorkspaceId, workspaceId]);

  const [selectedChannelIds, setSelectedChannelIds] = useState<string[] | null>(null);
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([]);
  const memberships = useMemo(() => myWorkspacesQuery.data ?? [], [myWorkspacesQuery.data]);
  const activeMembership = useMemo(
    () =>
      workspaceId === null
        ? (memberships[0] ?? null)
        : (memberships.find((workspace) => workspace.id === workspaceId) ?? null),
    [memberships, workspaceId],
  );

  const user = useMemo<UserProfile | null>(() => {
    if (!isSignedIn) return null;
    const source = userQuery.data
      ? toSourceUser(userQuery.data)
      : authUser
        ? {
            id: authUser.id,
            email: authUser.email,
            name: authUser.name ?? authUser.email,
            avatarUrl: authUser.image,
            orgId: workspaceId ?? "",
          }
        : null;
    if (!source) return source;
    if (!activeMembership) return { ...source, role: "viewer" };
    return { ...source, orgId: activeMembership.id, role: activeMembership.role };
  }, [isSignedIn, userQuery.data, authUser, workspaceId, activeMembership]);

  const brandProfiles = useMemo<BrandProfile[]>(
    () => brandProfilesQuery.data ?? [],
    [brandProfilesQuery.data],
  );

  const integrations = useMemo<PlatformAccount[]>(
    () => platformsQuery.data ?? [],
    [platformsQuery.data],
  );

  const selectedBrandProfile = useMemo(
    () => brandProfiles.find((profile) => profile.id === selectedBrandProfileId) ?? null,
    [brandProfiles, selectedBrandProfileId],
  );

  useEffect(() => {
    if (selectedBrandProfileId === null || brandProfilesQuery.data === undefined) return;
    if (!brandProfilesQuery.data.some((profile) => profile.id === selectedBrandProfileId)) {
      setBrandProfileId(null);
    }
  }, [brandProfilesQuery.data, selectedBrandProfileId, setBrandProfileId]);

  const workspaceName = activeMembership?.name ?? userQuery.data?.active_organization.name ?? null;
  const role = isWorkspaceRole(user?.role) ? user.role : "viewer";
  const isInstallationOwner = user?.isInstallationOwner === true;
  const isAdmin = role === "admin" || isInstallationOwner;
  const canManageSettings = can(role, isInstallationOwner, "member:read");
  const canWriteContent = can(role, isInstallationOwner, "content:write");
  const canManageConfiguration = can(role, isInstallationOwner, "brand-profile:manage");
  const canReadLogs = can(role, isInstallationOwner, "logs:read");
  const canReadAudit = can(role, isInstallationOwner, "audit:read");
  const canManageApiKeys = !impersonating;

  const defaultSelectedChannelIds = useMemo(
    () => integrations.filter(channelIsSelectable).map((account) => account.id),
    [integrations],
  );
  const effectiveSelectedChannelIds = selectedChannelIds ?? defaultSelectedChannelIds;

  const toggleChannelSelection = useCallback(
    (channelId: string) => {
      setSelectedChannelIds((previous) => {
        const selected = previous ?? defaultSelectedChannelIds;
        return selected.includes(channelId)
          ? selected.filter((id) => id !== channelId)
          : [...selected, channelId];
      });
    },
    [defaultSelectedChannelIds],
  );

  const refreshWorkspace = useCallback(async () => {
    await queryClient.invalidateQueries();
  }, [queryClient]);

  const isLoading =
    !isLoaded ||
    (isSignedIn === true &&
      (userQuery.isPending || brandProfilesQuery.isPending || myWorkspacesQuery.isPending));
  const firstError =
    userQuery.error ?? myWorkspacesQuery.error ?? brandProfilesQuery.error ?? platformsQuery.error;
  const error = firstError instanceof Error ? errorMessage(firstError, "") : null;

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      user,
      brandProfiles,
      integrations,
      selectedBrandProfileId,
      selectedBrandProfile,
      workspaceName,
      isAdmin,
      isInstallationOwner,
      canManageSettings,
      canWriteContent,
      canManageConfiguration,
      canReadLogs,
      canReadAudit,
      canManageApiKeys,
      selectedChannelIds: effectiveSelectedChannelIds,
      isLoading,
      channelsPending: platformsQuery.isPending,
      error,
      workspaces: memberships,
      selectedWorkspaceId: workspaceId,
      sessionScope: scope,
      selectWorkspace: setWorkspaceId,
      setSelectedBrandProfileId: setBrandProfileId,
      toggleChannelSelection,
      setSelectedChannelIds,
      refreshWorkspace,
      logout: signOut,
      selectedPlatforms,
      setSelectedPlatforms,
    }),
    [
      user,
      brandProfiles,
      integrations,
      selectedBrandProfileId,
      selectedBrandProfile,
      workspaceName,
      isAdmin,
      isInstallationOwner,
      canManageSettings,
      canWriteContent,
      canManageConfiguration,
      canReadLogs,
      canReadAudit,
      canManageApiKeys,
      effectiveSelectedChannelIds,
      isLoading,
      platformsQuery.isPending,
      error,
      memberships,
      scope,
      setWorkspaceId,
      workspaceId,
      setBrandProfileId,
      toggleChannelSelection,
      refreshWorkspace,
      signOut,
      selectedPlatforms,
      setSelectedPlatforms,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }
  return context;
}
