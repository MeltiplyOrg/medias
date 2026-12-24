import { errorMessage } from "@medias/domain";
import React, { useEffect, useRef, useState } from "react";
import { useSearchParamsState } from "@/lib/navigation";
import type { SignInSearch } from "@/lib/sign-in-search";
import { useNavigate } from "@tanstack/react-router";
import { QueryClientContext } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { StandalonePage, StandalonePanel } from "@medias/ui/standalone-page";
import { useStageRoom } from "@/components/stage/use-stage-room";
import { Button } from "@medias/ui/button";
import { AuthField } from "@/components/auth/auth-field";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { SignInSample } from "./sign-in-sample";
import { SignInStage } from "./sign-in-stage";
import { useSetupStep } from "./use-setup-step";
import { SetupProgress } from "@/components/stage/setup-progress";
import { StepSlide } from "@/components/stage/step-slide";
import { Alert } from "@medias/ui/alert";
import { AuthRequestError, authClient, type DeploymentMode } from "@/lib/auth-client";
import { clearQueryCacheForCredentialTransition } from "@/lib/auth-session";
import { localDevOwnerSignIn } from "@/lib/dev-sign-in";
import { isDevMode } from "@/lib/env";
import { PasswordField } from "@/components/auth/password-field";
import { useI18n } from "@/lib/i18n";
import {
  clearSetupDraft,
  readSetupDraft,
  writeSetupDraft,
} from "@/components/onboarding/setup-draft";

export interface SignInFormProps {
  onSuccess?: () => void;
  redirectTo?: string;
  search?: SignInSearch;
}

type Mode =
  | "loading"
  | "unavailable"
  | "setup"
  | "signup"
  | "verify"
  | "signin"
  | "recovery"
  | "reset"
  | "factor";

type RateLimitAction =
  | "sign-in"
  | "sign-up"
  | "request-password-reset"
  | "reset-password"
  | "two-factor"
  | "verify";

function rateLimitActionForMode(mode: Mode): RateLimitAction {
  if (mode === "setup" || mode === "signup") return "sign-up";
  if (mode === "recovery") return "request-password-reset";
  if (mode === "reset") return "reset-password";
  if (mode === "factor") return "two-factor";
  if (mode === "verify") return "verify";
  return "sign-in";
}

function useOwnerEntry({ onSuccess, redirectTo = "/posts", search = {} }: SignInFormProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = React.useContext(QueryClientContext);
  const [, setParams] = useSearchParamsState();
  const [resetToken] = useState(() => search.token ?? null);
  const [linkError] = useState(() => search.error === true);
  const [mode, setMode] = useState<Mode>("loading");
  const [deploymentMode, setDeploymentMode] = useState<DeploymentMode>("selfhost");
  const [draft] = useState(readSetupDraft);
  const [email, setEmail] = useState(() => draft?.email ?? "");
  const [name, setName] = useState(() => draft?.name ?? "");
  const [password, setPassword] = useState("");
  const [setupSecret, setSetupSecret] = useState("");
  const [workspaceNameDraft, setWorkspaceNameDraft] = useState(() => ({
    touched: Boolean(draft?.workspaceName),
    value: draft?.workspaceName ?? "",
  }));
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(() =>
    search.verified === true && !linkError ? t("Email verified.") : null,
  );
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [resendCooldown, setResendCooldown] = useState({ email: "", readyAt: 0 });
  const [resendNow, setResendNow] = useState(() => Date.now());
  const [rateLimit, setRateLimit] = useState<{
    action: RateLimitAction;
    message: string;
    readyAt: number;
  } | null>(null);
  const [rateLimitNow, setRateLimitNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    authClient
      .setupStatus()
      .then((status) => {
        if (!cancelled) {
          setDeploymentMode(status.deploymentMode);
          const initialMode: Mode = resetToken
            ? "reset"
            : status.deploymentMode === "cloud"
              ? search.signup
                ? "signup"
                : "signin"
              : !status.initialized
                ? "setup"
                : "signin";
          setMode(initialMode);
          if (initialMode === "signin" && isDevMode()) {
            setEmail((current) => current || localDevOwnerSignIn.email);
            setPassword((current) => current || localDevOwnerSignIn.password);
          }
          setError(
            linkError
              ? "This link is invalid or expired. Request a new verification or password reset link."
              : null,
          );
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setMode("unavailable");
          setError(errorMessage(cause, "Could not check installation status."));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, resetToken, linkError, search.signup]);

  useEffect(() => {
    if (search.token) setParams({}, { replace: true });
  }, [search.token, setParams]);

  useEffect(() => {
    if (mode !== "setup" && mode !== "signup") return;
    writeSetupDraft({
      email,
      name,
      workspaceName: workspaceNameDraft.touched ? workspaceNameDraft.value : "",
    });
  }, [email, mode, name, workspaceNameDraft]);

  useEffect(() => {
    if (resendCooldown.readyAt <= Date.now()) return;
    const id = setInterval(() => {
      const current = Date.now();
      setResendNow(current);
      if (current >= resendCooldown.readyAt) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [resendCooldown]);

  useEffect(() => {
    if (!rateLimit || rateLimit.readyAt <= Date.now()) return;
    const id = setInterval(() => {
      const current = Date.now();
      setRateLimitNow(current);
      if (current >= rateLimit.readyAt) {
        clearInterval(id);
        setRateLimit(null);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [rateLimit]);

  const complete = (destination = redirectTo) => {
    if (queryClient) clearQueryCacheForCredentialTransition(queryClient);
    if (onSuccess) onSuccess();
    else void navigate({ href: destination, replace: true });
  };

  const switchTo = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const backToSignIn = () => {
    setCode("");
    switchTo("signin");
  };

  const derivedLabel = (name.trim() || email.trim().split("@")[0] || "Medias").slice(0, 180);
  const derivedWorkspaceName = t("{name}'s workspace", { name: derivedLabel });
  const chosenWorkspaceName = workspaceNameDraft.touched ? workspaceNameDraft.value.trim() : "";
  const workspaceNameValue = workspaceNameDraft.touched
    ? workspaceNameDraft.value
    : derivedWorkspaceName;
  const rateLimitAction = rateLimitActionForMode(mode);
  const activeRateLimit =
    rateLimit?.action === rateLimitAction && rateLimitNow < rateLimit.readyAt ? rateLimit : null;
  const rateLimitCoolingDown = activeRateLimit !== null;

  const authFailureMessage = (cause: unknown): string => {
    if (cause instanceof AuthRequestError) {
      if (cause.code === "ACCOUNT_SUSPENDED") {
        return t("This account is suspended. Contact a workspace administrator to restore access.");
      }
      if (cause.status === 429 && cause.retryAfterSeconds !== undefined) {
        const minutes = Math.max(1, Math.ceil(cause.retryAfterSeconds / 60));
        return minutes === 1
          ? t("Too many authentication attempts. Try again in about 1 minute.")
          : t("Too many authentication attempts. Try again in about {minutes} minutes.", {
              minutes,
            });
      }
    }
    return errorMessage(cause, t("Authentication failed. Please try again."));
  };

  const rateLimitAllowsSubmit = (): boolean => {
    if (!rateLimit || rateLimit.action !== rateLimitAction) return true;
    const current = Date.now();
    setRateLimitNow(current);
    if (current < rateLimit.readyAt) return false;
    setRateLimit(null);
    return true;
  };

  const recordAuthFailure = (cause: unknown) => {
    const message = authFailureMessage(cause);
    if (
      cause instanceof AuthRequestError &&
      cause.status === 429 &&
      cause.retryAfterSeconds !== undefined
    ) {
      setRateLimit({
        action: rateLimitAction,
        message,
        readyAt: Date.now() + cause.retryAfterSeconds * 1000,
      });
      setRateLimitNow(Date.now());
      setError(null);
      return;
    }
    setError(message);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!rateLimitAllowsSubmit()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "setup" || mode === "signup") {
        const result = await authClient.signUpEmail({
          name: name.trim(),
          email: email.trim(),
          password,
          ...(mode === "setup" ? { setupSecret } : {}),
          ...(chosenWorkspaceName ? { workspaceName: chosenWorkspaceName } : {}),
        });
        setSetupSecret("");
        setPassword("");
        clearSetupDraft();
        if (result.token) complete(mode === "signup" ? "/welcome" : redirectTo);
        else if (mode === "signup") setMode("verify");
        else {
          setMode("signin");
          setNotice(
            t("Owner account created. Check your email to verify your address, then sign in."),
          );
        }
      } else if (mode === "recovery") {
        await authClient.requestPasswordReset({ email: email.trim() });
        setNotice(
          t("If this address belongs to your account, a password reset link will arrive by email."),
        );
      } else if (mode === "reset" && resetToken) {
        await authClient.resetPassword({ token: resetToken, newPassword: password });
        setPassword("");
        setMode("signin");
        setNotice(t("Password updated."));
      } else if (mode === "factor") {
        await authClient.verifySecondFactor(code.trim(), backup);
        setCode("");
        complete();
      } else {
        const result = await authClient.signInEmail({ email: email.trim(), password });
        setPassword("");
        if (result.twoFactorRedirect) setMode("factor");
        else complete();
      }
    } catch (cause) {
      recordAuthFailure(cause);
      if (mode === "setup") {
        try {
          if ((await authClient.setupStatus()).initialized) {
            setMode("signin");
            setSetupSecret("");
            setPassword("");
            setNotice(
              t(
                "This installation now has an owner. Sign in, or resend verification if this is your account.",
              ),
            );
          }
        } catch {
          return;
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!email.trim()) {
      setError(t("Enter your email address first."));
      return;
    }
    if (resendCooldown.email === email.trim() && Date.now() < resendCooldown.readyAt) return;
    setBusy(true);
    setError(null);
    try {
      await authClient.resendVerification(email.trim());
      setResendCooldown({ email: email.trim(), readyAt: Date.now() + 30_000 });
      setResendNow(Date.now());
      setNotice(t("If verification is needed, a new link will arrive by email."));
    } catch (cause) {
      setError(errorMessage(cause, t("Could not send a verification link.")));
    } finally {
      setBusy(false);
    }
  };

  const heading =
    mode === "setup"
      ? t("Make this workspace yours.")
      : mode === "signup"
        ? t("Create your account.")
        : mode === "verify"
          ? t("Check your email.")
          : mode === "recovery"
            ? t("Recover your access.")
            : mode === "reset"
              ? t("Choose a new password.")
              : mode === "factor"
                ? t("One more security check.")
                : t("Welcome back.");
  return {
    mode,
    deploymentMode,
    setMode,
    email,
    setEmail,
    name,
    setName,
    password,
    setPassword,
    setupSecret,
    setSetupSecret,
    workspaceName: workspaceNameDraft.touched ? workspaceNameDraft.value : "",
    setWorkspaceName: (value: string) => {
      setWorkspaceNameDraft({ touched: true, value });
    },
    workspaceNameValue,
    code,
    setCode,
    backup,
    setBackup,
    error: activeRateLimit?.message ?? error,
    setError,
    notice,
    busy,
    setAttempt,
    heading,
    submit,
    resend,
    resendCoolingDown: resendCooldown.email === email.trim() && resendNow < resendCooldown.readyAt,
    rateLimitCoolingDown,
    switchTo,
    backToSignIn,
  };
}

export function SignInForm(props: SignInFormProps): React.ReactElement {
  const { t } = useI18n();
  const {
    mode,
    deploymentMode,
    setMode,
    email,
    setEmail,
    name,
    setName,
    password,
    setPassword,
    setupSecret,
    setSetupSecret,
    setWorkspaceName,
    workspaceNameValue,
    code,
    setCode,
    backup,
    setBackup,
    error,
    setError,
    notice,
    busy,
    setAttempt,
    heading,
    submit,
    resend,
    resendCoolingDown,
    rateLimitCoolingDown,
    switchTo,
    backToSignIn,
  } = useOwnerEntry(props);
  const isCloud = deploymentMode === "cloud";
  const stageRoom = useStageRoom();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (mode !== "loading") headingRef.current?.focus({ preventScroll: true });
  }, [mode]);
  const { step, setStep, formRef } = useSetupStep(mode);
  const [focused, setFocused] = useState("");
  const settingUp = mode === "setup";
  const stepped = settingUp || mode === "signup";
  const lastStep = settingUp ? 2 : 1;
  const earlierStep = stepped && step < lastStep;
  const shows = (onStep: number, modes: readonly string[]) =>
    stepped ? step === onStep : modes.includes(mode);
  const stepHeading = [heading, t("Name your workspace."), t("Paste your setup secret.")];
  const verifying = mode === "verify";
  const onSubmit = (event: React.FormEvent) => {
    if (!earlierStep) return void submit(event);
    event.preventDefault();
    setStep(step + 1);
  };

  const backToSignInButton = (
    <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={backToSignIn}>
      {t("Back to sign in")}
    </Button>
  );

  return (
    <StandalonePage
      className={stageRoom ? undefined : "sm:py-6"}
      stage={
        stageRoom && (
          <SignInStage
            mode={mode}
            step={step}
            focused={focused}
            name={name}
            email={email}
            workspaceName={workspaceNameValue}
            secretLength={setupSecret.length}
            code={code}
            backup={backup}
          />
        )
      }
    >
      <div
        className="flex w-full max-w-md flex-col items-center gap-4"
        onFocus={(event) => setFocused(event.target.id)}
      >
        <StandalonePanel
          eyebrow={
            (stepped || (verifying && isCloud)) && (
              <SetupProgress
                path={settingUp ? "owner" : "signup"}
                current={verifying ? 2 : step}
                onSelect={verifying ? undefined : setStep}
              />
            )
          }
          titleRef={headingRef}
          title={stepped ? stepHeading[step] : heading}
          description={
            mode === "signup" && !earlierStep
              ? t("We’ll send a verification link to your email address.")
              : mode === "verify"
                ? t("We sent a verification link to {email}.", { email: email.trim() })
                : mode === "reset"
                  ? t(
                      "Use a unique password or a long passphrase. All previous sessions will be signed out.",
                    )
                  : undefined
          }
        >
          {error && (
            <Alert id="auth-error" variant="destructive">
              {t(error)}
            </Alert>
          )}
          {notice && (
            <p role="status" className="text-sm leading-relaxed text-ink-2">
              {notice}
            </p>
          )}
          {mode === "loading" ? (
            <MeasuredSkeleton label={t("Checking installation…")} sample={<SignInSample />} />
          ) : mode === "unavailable" ? (
            <Button
              onClick={() => {
                setMode("loading");
                setAttempt((value) => value + 1);
              }}
            >
              {t("Try again")}
            </Button>
          ) : mode === "verify" ? (
            <div className="space-y-5">
              <Button
                type="button"
                size="lg"
                className="w-full"
                disabled={busy || resendCoolingDown}
                onClick={() => void resend()}
              >
                {busy ? t("Please wait…") : t("Resend verification")}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
              {backToSignInButton}
            </div>
          ) : (
            <form
              ref={formRef}
              onSubmit={onSubmit}
              aria-busy={busy}
              aria-describedby={error ? "auth-error" : undefined}
            >
              <StepSlide step={step}>
                <div className="space-y-5">
                  {shows(0, ["signup"]) && (
                    <AuthField
                      id="auth-name"
                      label={t("Your name")}
                      autoComplete="name"
                      required
                      maxLength={100}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      disabled={busy}
                    />
                  )}
                  {shows(0, ["signup", "signin", "recovery"]) && (
                    <AuthField
                      id="auth-email"
                      label={t("Email address")}
                      type="email"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      disabled={busy}
                    />
                  )}
                  {shows(0, ["signup", "signin", "reset"]) && (
                    <PasswordField
                      id="auth-password"
                      label={t("Password")}
                      autoComplete={mode === "signin" ? "current-password" : "new-password"}
                      minLength={mode === "signin" ? undefined : 8}
                      maxLength={128}
                      required
                      value={password}
                      onChange={setPassword}
                      disabled={busy}
                      hint={
                        mode === "signin"
                          ? undefined
                          : t("8–128 characters. Passphrases and password managers welcome.")
                      }
                    />
                  )}
                  {shows(1, []) && (
                    <AuthField
                      id="auth-workspace"
                      label={t("Workspace name")}
                      autoComplete="organization"
                      required
                      maxLength={200}
                      value={workspaceNameValue}
                      onChange={(event) => setWorkspaceName(event.target.value)}
                      disabled={busy}
                      hint={t(
                        "Every member shares this Workspace, and you can rename it later in Settings.",
                      )}
                    />
                  )}
                  {settingUp && step === lastStep && (
                    <PasswordField
                      id="auth-setup"
                      label={t("Setup secret")}
                      autoComplete="off"
                      required
                      minLength={32}
                      value={setupSecret}
                      onChange={setSetupSecret}
                      disabled={busy}
                      hint={t(
                        "Use AUTH_SETUP_SECRET from your private deployment environment. It is not your account password.",
                      )}
                    />
                  )}
                  {mode === "factor" && (
                    <AuthField
                      id="auth-code"
                      label={backup ? t("Backup code") : t("Authenticator code")}
                      autoComplete="one-time-code"
                      inputMode={backup ? "text" : "numeric"}
                      required
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      disabled={busy}
                    />
                  )}
                  <Button
                    type="submit"
                    size="lg"
                    className="w-full"
                    disabled={busy || rateLimitCoolingDown}
                  >
                    {busy
                      ? t("Please wait…")
                      : earlierStep
                        ? t("Continue")
                        : settingUp
                          ? t("Create owner account")
                          : mode === "signup"
                            ? t("Create account")
                            : mode === "recovery"
                              ? t("Send reset link")
                              : mode === "reset"
                                ? t("Update password")
                                : mode === "factor"
                                  ? t("Verify and sign in")
                                  : t("Sign in")}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                  {stepped && step > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-full"
                      disabled={busy}
                      onClick={() => setStep(step - 1)}
                    >
                      {t("Back")}
                    </Button>
                  )}
                  {mode === "signin" && (
                    <div className="flex flex-wrap justify-between gap-2">
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto p-0 text-xs"
                        disabled={busy}
                        onClick={() => switchTo("recovery")}
                      >
                        {t("Forgot password?")}
                      </Button>
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto p-0 text-xs"
                        disabled={busy || resendCoolingDown}
                        onClick={() => void resend()}
                      >
                        {t("Resend verification")}
                      </Button>
                      {isCloud && (
                        <Button
                          type="button"
                          variant="link"
                          className="h-auto p-0 text-xs"
                          disabled={busy}
                          onClick={() => switchTo("signup")}
                        >
                          {t("Create account")}
                        </Button>
                      )}
                    </div>
                  )}
                  {mode === "signup" && step === 0 && (
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0 text-xs"
                      disabled={busy}
                      onClick={backToSignIn}
                    >
                      {t("I already have an account")}
                    </Button>
                  )}
                  {mode === "factor" && (
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0 text-xs"
                      disabled={busy}
                      onClick={() => {
                        setBackup(!backup);
                        setCode("");
                        setError(null);
                      }}
                    >
                      {backup ? t("Use authenticator instead") : t("Use a backup code")}
                    </Button>
                  )}
                  {(mode === "recovery" || mode === "factor" || mode === "reset") &&
                    backToSignInButton}
                </div>
              </StepSlide>
            </form>
          )}
        </StandalonePanel>
      </div>
    </StandalonePage>
  );
}
