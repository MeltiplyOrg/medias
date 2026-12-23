import type { WorkspaceCapability } from "@medias/domain";
import type { ResolvedActor } from "./actor-types";

const scopes = new Map<string, WorkspaceCapability>([
  ["GET /api/v1/analytics", "content:read"],
  ["GET /api/v1/analytics/posts", "content:read"],
  ["GET /api/v1/analytics/dashboard", "content:read"],
  ["GET /api/v1/analytics/:distributionId", "content:read"],
  ["POST /api/v1/asset-upload-sessions", "content:write"],
  ["GET /api/v1/asset-upload-sessions/:sessionId", "content:write"],
  ["DELETE /api/v1/asset-upload-sessions/:sessionId", "content:write"],
  ["POST /api/v1/asset-upload-sessions/:sessionId/parts", "content:write"],
  ["POST /api/v1/asset-upload-sessions/:sessionId/complete", "content:write"],
  ["GET /api/v1/assets/:assetId", "content:read"],
  ["DELETE /api/v1/assets/:assetId", "content:write"],
  ["GET /api/v1/brand-profiles", "brand-profile:read"],
  ["POST /api/v1/brand-profiles", "brand-profile:manage"],
  ["GET /api/v1/brand-profiles/deleted", "brand-profile:manage"],
  ["GET /api/v1/brand-profiles/:profileId", "brand-profile:read"],
  ["PATCH /api/v1/brand-profiles/:profileId", "brand-profile:manage"],
  ["DELETE /api/v1/brand-profiles/:profileId", "brand-profile:manage"],
  ["POST /api/v1/brand-profiles/:profileId/restore", "brand-profile:manage"],
  ["GET /api/v1/distributions", "content:read"],
  ["GET /api/v1/distributions/:distributionId", "content:read"],
  ["PATCH /api/v1/distributions/:distributionId", "content:write"],
  ["DELETE /api/v1/distributions/:distributionId", "content:write"],
  ["GET /api/v1/distributions/:distributionId/broadcast", "content:write"],
  ["POST /api/v1/distributions/:distributionId/broadcast/end", "content:write"],
  ["POST /api/v1/distributions/:distributionId/retry", "content:write"],
  ["GET /api/v1/calendar", "content:read"],
  ["GET /api/v1/inbox", "content:read"],
  ["POST /api/v1/inbox/:commentId/reply", "content:write"],
  ["GET /api/v1/platforms/capabilities", "channel:read"],
  ["GET /api/v1/platforms", "channel:read"],
  ["GET /api/v1/platforms/:platform/connect", "channel:manage"],
  ["GET /api/v1/oauth-selections/:selectionId", "channel:manage"],
  ["DELETE /api/v1/oauth-selections/:selectionId", "channel:manage"],
  ["POST /api/v1/oauth-selections/:selectionId/confirm", "channel:manage"],
  ["DELETE /api/v1/platforms/:accountId", "channel:manage"],
  ["GET /api/v1/logs", "logs:read"],
  ["GET /api/v1/logs/export", "logs:read"],
  ["GET /api/v1/logs/histogram", "logs:read"],
  ["GET /api/v1/logs/traces/:traceId", "logs:read"],
  ["GET /api/v1/platforms/:accountId/publishing-requirements", "channel:read"],
  ["GET /api/v1/posts", "content:read"],
  ["POST /api/v1/posts", "content:write"],
  ["GET /api/v1/posts/:postId", "content:read"],
  ["PATCH /api/v1/posts/:postId", "content:write"],
  ["DELETE /api/v1/posts/:postId", "content:write"],
  ["POST /api/v1/posts/:postId/schedule", "content:write"],
  ["GET /api/v1/publishing-preferences", "content:read"],
  ["PUT /api/v1/publishing-preferences", "preferences:manage"],
  ["GET /api/v1/queues", "content:read"],
  ["POST /api/v1/queues", "brand-profile:manage"],
  ["GET /api/v1/queues/:queueId", "content:read"],
  ["PATCH /api/v1/queues/:queueId", "brand-profile:manage"],
  ["DELETE /api/v1/queues/:queueId", "brand-profile:manage"],
  ["DELETE /api/v1/queues/:queueId/posts/:postId", "content:write"],
  ["GET /api/v1/workspaces/:workspaceId/audit", "audit:read"],
  ["PATCH /api/v1/workspaces/:workspaceId", "workspace:rename"],
  ["GET /api/v1/workspaces/:workspaceId/invitations", "member:read"],
  ["POST /api/v1/workspaces/:workspaceId/invitations", "member:invite"],
  ["DELETE /api/v1/workspaces/:workspaceId/invitations/:invitationId", "member:invite"],
  ["POST /api/v1/workspaces/:workspaceId/invitations/:invitationId/resend", "member:invite"],
  ["GET /api/v1/workspaces/:workspaceId/members", "member:read"],
  ["PATCH /api/v1/workspaces/:workspaceId/members/:memberId", "member:manage"],
  ["DELETE /api/v1/workspaces/:workspaceId/members/:memberId", "member:manage"],
]);

export function apiKeyScope(method: string, route: string) {
  return scopes.get((method === "HEAD" ? "GET" : method) + " " + route);
}

export function apiKeyAllowed(
  actor: ResolvedActor,
  method: string,
  route: string,
  request: Request,
) {
  if (!actor.apiKey) return true;
  const workspace = request.headers.get("X-Workspace-ID")?.trim().toLowerCase();
  if (workspace && workspace !== actor.workspace.id) return false;
  if (
    route.startsWith("/api/v1/workspaces/:") &&
    new URL(request.url).pathname.split("/")[4]?.toLowerCase() !== actor.workspace.id
  )
    return false;
  if ((method === "GET" || method === "HEAD") && route === "/api/v1/users/me") return true;
  const scope = apiKeyScope(method, route);
  return scope !== undefined && actor.apiKey.permissions.includes(scope);
}
