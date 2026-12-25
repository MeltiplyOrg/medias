import { ShieldCheck } from "lucide-react";
import { workspaceRoleLabel } from "@/lib/format";
import type { useI18n } from "@/lib/i18n";

export function invitationHeading(
  t: ReturnType<typeof useI18n>["t"],
  invitation: {
    email: string;
    role: Parameters<typeof workspaceRoleLabel>[1];
    workspace_name: string;
  },
) {
  return {
    eyebrow: (
      <span className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-ink-3">
        <ShieldCheck className="size-3.5" aria-hidden="true" />
        {t("Workspace invitation")}
      </span>
    ),
    title: t("Join {workspace}", { workspace: invitation.workspace_name }),
    description: t("You were invited as {role} for {email}.", {
      email: invitation.email,
      role: workspaceRoleLabel(t, invitation.role),
    }),
  };
}
