import { StandaloneHeading } from "@medias/ui/standalone-page";
import { invitationHeading } from "@/components/auth/invitation-heading";
import { InvitationSignUp } from "@/components/auth/invitation-sign-up";
import { useI18n } from "@/lib/i18n";

const ignore = () => undefined;

export function InvitationSample({ signedIn }: { signedIn: boolean }) {
  const { t } = useI18n();
  return (
    <div className="space-y-7">
      <StandaloneHeading
        {...invitationHeading(t, {
          email: "creator@example.com",
          role: "editor",
          workspace_name: t("Medias Workspace"),
        })}
      />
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
