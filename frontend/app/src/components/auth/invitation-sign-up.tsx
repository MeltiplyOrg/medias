import type * as React from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, MailCheck } from "lucide-react";
import { Button } from "@medias/ui/button";
import { AuthField } from "@/components/auth/auth-field";
import { PasswordField } from "@/components/auth/password-field";
import { useI18n } from "@/lib/i18n";

interface InvitationSignUpProps {
  busy: boolean;
  children?: React.ReactNode;
  disabled: boolean;
  email: string;
  name: string;
  onName: (value: string) => void;
  onPassword: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  password: string;
  signInTo: string;
}

export function InvitationSignUp({
  busy,
  children,
  disabled,
  email,
  name,
  onName,
  onPassword,
  onSubmit,
  password,
  signInTo,
}: InvitationSignUpProps): React.ReactElement {
  const { t } = useI18n();
  return (
    <form onSubmit={onSubmit} className="space-y-4" aria-busy={busy}>
      {children}
      <AuthField
        id="invite-name"
        label={t("Your name")}
        autoComplete="name"
        maxLength={100}
        required
        value={name}
        onChange={(event) => onName(event.target.value)}
        disabled={disabled}
      />
      <AuthField
        id="invite-email"
        label={t("Email address")}
        type="email"
        autoComplete="username"
        readOnly
        value={email}
        hint={t("The invitation is locked to this email address.")}
      />
      <PasswordField
        id="invite-password"
        label={t("Password")}
        autoComplete="new-password"
        minLength={8}
        maxLength={128}
        required
        value={password}
        onChange={onPassword}
        disabled={disabled}
        hint={t("8–128 characters. Passphrases and password managers welcome.")}
      />
      <Button type="submit" className="w-full" disabled={disabled}>
        {busy ? t("Please wait…") : t("Create account")}
        <ArrowRight className="size-4" aria-hidden="true" />
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <span className="inline-flex items-center gap-1.5 text-ink-3">
          <MailCheck className="size-3.5" aria-hidden="true" />
          {t("Email verification is required before joining.")}
        </span>
        <Link
          className="inline-flex items-center font-medium text-ink underline-offset-4 pointer-coarse:min-h-11 hover:underline"
          to={signInTo}
        >
          {t("I already have an account")}
        </Link>
      </div>
    </form>
  );
}
