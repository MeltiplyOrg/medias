import type { SessionClaims } from "@medias/auth";
import type { WorkspaceRole } from "@medias/domain";

export interface ResolvedActor {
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
