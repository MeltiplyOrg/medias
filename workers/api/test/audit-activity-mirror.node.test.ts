import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { auditActorFromResolved, recordWorkspaceAuditEffect } from "../src/audit";
import type { ResolvedActor } from "../src/actor-types";

const orgId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";
const apiKeyId = "00000000-0000-4000-8000-000000000003";

const sessionActor: ResolvedActor = {
  authUserId: "auth-user",
  claims: { organizationId: orgId, organizationRole: "admin", subject: "auth-user" },
  displayName: "Admin",
  email: "admin@medias.local",
  isInstallationOwner: false,
  role: "admin",
  userId,
  workspace: { id: orgId, name: "Workspace", slug: "workspace" },
};

async function mirroredSourceAndKey(actor: ResolvedActor) {
  const statements: (readonly unknown[] | undefined)[] = [];
  await Effect.runPromise(
    recordWorkspaceAuditEffect(
      {
        query: (text, values) => {
          if (text.includes("INSERT INTO activity_logs")) statements.push(values);
          return Effect.succeed({ rowCount: 0, rows: [] } as never);
        },
      },
      {
        action: "brand_profile.created",
        actor: auditActorFromResolved(actor),
        orgId,
        requestId: "request-audit",
        targetId: orgId,
        targetType: "workspace",
      },
    ),
  );
  const columns = statements[0] as readonly (readonly unknown[])[];
  const column = (index: number) => columns[index]?.[0];
  return { apiKeyId: column(17), source: column(9) };
}

describe("audit activity mirror", () => {
  it("attributes an API key action to the key", async () => {
    await expect(
      mirroredSourceAndKey({ ...sessionActor, apiKey: { id: apiKeyId, permissions: [] } }),
    ).resolves.toEqual({ apiKeyId, source: "api_key" });
  });

  it("attributes a session action to the web app", async () => {
    await expect(mirroredSourceAndKey(sessionActor)).resolves.toEqual({
      apiKeyId: null,
      source: "web",
    });
  });
});
