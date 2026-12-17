import type { SessionClaims } from "@medias/auth";
import type { WorkspaceCapability, WorkspaceRole } from "@medias/domain";

export interface ResolvedActor {
  apiKey?: { id: string; permissions: readonly WorkspaceCapability[] };
  authUserId: string;
  impersonatedBy?: string;
  claims: SessionClaims;
  displayName: string | null;
  email: string;
  isInstallationOwner: boolean;
  role: WorkspaceRole;
  userId: string;
  workspace: {
    id: string;
    name: string;
    slug: string;
  };
}
