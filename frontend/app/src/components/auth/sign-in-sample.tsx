import { ArrowRight } from "lucide-react";
import { Button } from "@medias/ui/button";
import { AuthField } from "@/components/auth/auth-field";
import { PasswordField } from "@/components/auth/password-field";
import { useI18n } from "@/lib/i18n";

export function SignInSample() {
  const { t } = useI18n();
  return (
    <div className="space-y-5">
      <AuthField id="sign-in-sample-email" label={t("Email address")} readOnly />
      <PasswordField
        id="sign-in-sample-password"
        label={t("Password")}
        autoComplete="off"
        disabled={false}
        value=""
        onChange={() => undefined}
      />
      <Button size="lg" className="w-full">
        {t("Sign in")}
        <ArrowRight className="size-4" />
      </Button>
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="link" className="h-auto p-0 text-xs">
          {t("Forgot password?")}
        </Button>
        <Button variant="link" className="h-auto p-0 text-xs">
          {t("Resend verification")}
        </Button>
      </div>
    </div>
  );
}
