import { errorMessage } from "@medias/domain";
import React, { useEffect, useRef, useState } from "react";
import { deepEqual, useBlocker } from "@tanstack/react-router";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { Alert } from "@medias/ui/alert";
import {
  CenterAlertDialog,
  CenterAlertDialogAction,
  CenterAlertDialogCancel,
  CenterAlertDialogContent,
  CenterAlertDialogDescription,
  CenterAlertDialogFooter,
  CenterAlertDialogHeader,
  CenterAlertDialogTitle,
} from "@medias/ui/center-alert-dialog";
import { useMediasAuth } from "./auth-provider";
import { ApiKeys } from "./api-keys";
import { BackupCodesPanel } from "./backup-codes-panel";
import { PasswordField } from "./password-field";
import { authClient } from "@/lib/auth-client";
import { useI18n } from "@/lib/i18n";
import { SectionCard } from "@medias/ui/section-card";

export function AccountSecurity(): React.ReactElement {
  const { refreshSession, user, signOut, workspaceId, impersonating } = useMediasAuth();
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [enrollment, setEnrollment] = useState<{ totpURI?: string; backupCodes?: string[] } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [apiKeyGuard, setApiKeyGuard] = useState(false);
  const [confirmDisableOpen, setConfirmDisableOpen] = useState(false);
  const signingOut = useRef(false);
  const departureBlocked = busy || enrollment !== null || apiKeyGuard;
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      departureBlocked &&
      !signingOut.current &&
      (current.pathname !== next.pathname || !deepEqual(current.search, next.search)),
    enableBeforeUnload: false,
    withResolver: true,
  });
  useEffect(() => {
    if (!departureBlocked) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (signingOut.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [departureBlocked]);
  useEffect(() => {
    if (blocker.status === "blocked" && !departureBlocked) blocker.reset();
  }, [blocker, departureBlocked]);

  const signOutAfterSecurityChange = async () => {
    signingOut.current = true;
    if (blocker.status === "blocked") blocker.reset();
    await signOut();
  };

  const updateCurrentPassword = (value: string) => {
    setPassword(value);
    setError(null);
  };
  const updateNewPassword = (value: string) => {
    setNewPassword(value);
    setConfirmPasswordError(null);
    setError(null);
  };
  const updateConfirmPassword = (value: string) => {
    setConfirmPassword(value);
    setConfirmPasswordError(null);
    setError(null);
  };
  const updateCode = (value: string) => {
    setCode(value);
    setError(null);
  };

  const backupCodes = enrollment?.backupCodes ?? [];

  const act = async (
    action: "enable" | "disable" | "generate-backup-codes" | "confirm" | "password" | "cancel",
  ) => {
    if (busy) return;
    if (!password) {
      setError(t("Enter your current password to continue."));
      return;
    }
    if (action === "password" && newPassword !== confirmPassword) {
      setConfirmPasswordError(t("New passwords do not match."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (action === "confirm") {
        await authClient.verifySecondFactor(code.trim());
        await signOutAfterSecurityChange();
      } else if (action === "password") {
        await authClient.changePassword({ currentPassword: password, newPassword });
        await signOutAfterSecurityChange();
      } else {
        const result = await authClient.manageTwoFactor(
          action === "cancel" ? "disable" : action,
          password,
        );
        if (action === "disable") {
          setEnrollment(null);
          await signOutAfterSecurityChange();
        } else if (action === "cancel") {
          await refreshSession();
          setEnrollment(null);
          setCode("");
        } else {
          setEnrollment(result);
        }
      }
    } catch (cause) {
      setError(errorMessage(cause, t("Could not update account security.")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={t("Account security")} className="space-y-4">
      <SectionCard
        title={t("Password and two-factor")}
        description={t(
          "Protect your account. Changes to your password or authenticator sign out previous sessions.",
        )}
      >
        {error && blocker.status !== "blocked" && <Alert variant="destructive">{error}</Alert>}
        {blocker.status === "blocked" && !apiKeyGuard && (
          <Alert variant="warning" role="status">
            {t("Finish or cancel the current security action before leaving this section.")}
          </Alert>
        )}
        <div className="space-y-5">
          <PasswordField
            id="security-password"
            label={t("Current password")}
            autoComplete="current-password"
            value={password}
            onChange={updateCurrentPassword}
            disabled={busy}
          />
          {enrollment ? (
            <div className="space-y-4">
              {enrollment.totpURI && (
                <div className="space-y-2">
                  <label htmlFor="authenticator-uri" className="text-sm font-medium text-ink">
                    {t("Authenticator setup key")}
                  </label>
                  <Input
                    id="authenticator-uri"
                    readOnly
                    value={new URL(enrollment.totpURI).searchParams.get("secret") ?? ""}
                  />
                  <p className="text-xs text-ink-2">
                    {t(
                      "Add a time-based account named Medias in your authenticator using this key. Keep it secret.",
                    )}
                  </p>
                </div>
              )}
              <BackupCodesPanel busy={busy} codes={backupCodes} />
              {enrollment.totpURI ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void act("confirm");
                  }}
                  className="space-y-3"
                >
                  <label htmlFor="enrollment-code" className="text-sm font-medium text-ink">
                    {t("Authenticator code")}
                  </label>
                  <Input
                    id="enrollment-code"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    required
                    value={code}
                    onChange={(event) => updateCode(event.target.value)}
                    disabled={busy}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={busy}>
                      {t("I saved my codes — verify")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        void act("cancel");
                      }}
                    >
                      {t("Cancel enrollment")}
                    </Button>
                  </div>
                </form>
              ) : (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    signOutAfterSecurityChange().catch(() => {
                      setError(
                        t(
                          "Could not confirm server sign-out. Sign in again to check your sessions.",
                        ),
                      );
                    });
                  }}
                >
                  {t("I saved my codes")}
                </Button>
              )}
            </div>
          ) : (
            <>
              <section className="space-y-3 border-t border-line-soft pt-4">
                <h3 className="text-sm font-medium text-ink">{t("Two-factor authentication")}</h3>
                <p className="text-sm text-ink-2">
                  {user?.twoFactorEnabled
                    ? t(
                        "An authenticator code is required at sign-in. Use a backup code if you lose your authenticator.",
                      )
                    : t(
                        "Add an authenticator app and save recovery codes before enabling this extra sign-in check.",
                      )}
                </p>
                {user?.twoFactorEnabled ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        void act("generate-backup-codes");
                      }}
                    >
                      {t("Replace backup codes")}
                    </Button>
                    <Button
                      variant="destructive"
                      disabled={busy}
                      onClick={() => {
                        if (!password) {
                          setError(t("Enter your current password to continue."));
                          return;
                        }
                        setError(null);
                        setConfirmDisableOpen(true);
                      }}
                    >
                      {t("Disable two-factor")}
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      void act("enable");
                    }}
                  >
                    {t("Set up authenticator")}
                  </Button>
                )}
              </section>
              <form
                className="space-y-3 border-t border-line-soft pt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void act("password");
                }}
              >
                <PasswordField
                  id="security-new-password"
                  label={t("New password")}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={newPassword}
                  onChange={updateNewPassword}
                  onInvalid={() => setError(null)}
                  disabled={busy}
                />
                <PasswordField
                  id="security-confirm-password"
                  label={t("Confirm new password")}
                  autoComplete="new-password"
                  maxLength={128}
                  required
                  value={confirmPassword}
                  onChange={updateConfirmPassword}
                  onInvalid={() => setError(null)}
                  error={confirmPasswordError}
                  disabled={busy}
                />
                <div className="flex justify-end">
                  <Button type="submit" disabled={busy}>
                    {t("Change password and sign out")}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </SectionCard>
      {user && !impersonating && !enrollment && (
        <ApiKeys
          key={JSON.stringify([user.id, workspaceId])}
          navigationBlocked={blocker.status === "blocked"}
          onDepartureGuardChange={setApiKeyGuard}
          workspaceId={workspaceId}
        />
      )}
      <CenterAlertDialog
        open={confirmDisableOpen}
        onOpenChange={(open) => !busy && setConfirmDisableOpen(open)}
      >
        <CenterAlertDialogContent>
          <CenterAlertDialogHeader>
            <CenterAlertDialogTitle>{t("Disable two-factor")}</CenterAlertDialogTitle>
            <CenterAlertDialogDescription>
              {t(
                "Protect your account. Changes to your password or authenticator sign out previous sessions.",
              )}
            </CenterAlertDialogDescription>
          </CenterAlertDialogHeader>
          <CenterAlertDialogFooter>
            <CenterAlertDialogCancel disabled={busy}>{t("Cancel")}</CenterAlertDialogCancel>
            <CenterAlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                setConfirmDisableOpen(false);
                void act("disable");
              }}
            >
              {t("Disable two-factor")}
            </CenterAlertDialogAction>
          </CenterAlertDialogFooter>
        </CenterAlertDialogContent>
      </CenterAlertDialog>
    </section>
  );
}
