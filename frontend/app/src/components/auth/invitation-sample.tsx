import { ShieldCheck } from "lucide-react";
import { InvitationSignUp } from "@/components/auth/invitation-sign-up";
import { workspaceRoleLabel } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const ignore = () => undefined;

export function InvitationSample({ signedIn }: { signedIn: boolean }) {
  const { t } = useI18n();
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <span className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-widest">
          <ShieldCheck className="size-3.5" />
          {t("Workspace invitation")}
        </span>
        <h1 className="text-(length:--text-title) font-semibold leading-8 tracking-page-title">
          {t("Join {workspace}", { workspace: t("Medias Workspace") })}
        </h1>
        <p className="text-sm leading-relaxed">
          {t("You were invited as {role} for {email}.", {
            email: "creator@example.com",
            role: workspaceRoleLabel(t, "editor"),
          })}
        </p>
      </div>
      {signedIn ? (
        <p className="text-sm">{t("Accepting your invitation…")}</p>
      ) : (
        <InvitationSignUp
          busy={false}
          disabled={false}
          email="creator@example.com"
          name=""
          onName={ignore}
          onPassword={ignore}
          onSubmit={ignore}
          password=""
          signInTo="/sign-in"
        />
      )}
    </div>
  );
}
