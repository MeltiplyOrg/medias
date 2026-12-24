import { errorMessage } from "@medias/domain";
import { QueryClientContext } from "@tanstack/react-query";
import { useContext, useEffect, useRef, useState } from "react";
import { useSearchParamsState } from "@/lib/navigation";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, ShieldCheck } from "lucide-react";

import { AuthBoundary } from "@/components/auth/auth-boundary";
import { handoffWorkspaceSelection, useMediasAuth } from "@/components/auth/auth-provider";
import { AppProviders } from "@/app/providers";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useInvitationPreview } from "@/lib/queries";
import { isInvitationToken } from "@/lib/invitation-token";
import { useAcceptWorkspaceInvitation } from "@/lib/queries";
import { authClient } from "@/lib/auth-client";
import { clearQueryCacheForCredentialTransition } from "@/lib/auth-session";
import { workspaceRoleLabel } from "@/lib/format";
import { InvitationSignUp } from "@/components/auth/invitation-sign-up";
import { useI18n } from "@/lib/i18n";
import { apiErrorCode, userFacingErrorMessage } from "@/lib/frontend-errors";
import { Button } from "@medias/ui/button";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { InvitationSample } from "@/components/auth/invitation-sample";
import { Alert } from "@medias/ui/alert";
import { StandalonePage, StandalonePanel } from "@medias/ui/standalone-page";
import { useStageRoom } from "@/components/stage/use-stage-room";
import { WorkspaceStage } from "@/components/stage/workspace-stage";

export default function InvitationAcceptRoute(): React.ReactElement {
  return (
    <AuthBoundary standalone>
      <AppProviders>
        <InvitationAcceptance />
      </AppProviders>
    </AuthBoundary>
  );
}

function invitationHeading(
  t: ReturnType<typeof useI18n>["t"],
  invitation: NonNullable<ReturnType<typeof useInvitationPreview>["data"]>,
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

function InvitationStage({
  typedName,
  focusedName,
  invitation,
  user,
}: {
  typedName: string;
  focusedName: boolean;
  invitation: ReturnType<typeof useInvitationPreview>["data"];
  user: ReturnType<typeof useMediasAuth>["user"];
}) {
  const { t } = useI18n();
  return (
    <WorkspaceStage
      spot={focusedName ? "account" : "workspace"}
      workspace={invitation?.workspace_name ?? t("Workspace")}
      account={{
        name: typedName || (user?.name ?? ""),
        email: invitation?.email ?? user?.email ?? "",
      }}
    />
  );
}

function InvitationMessages({ error, notice }: { error: string | null; notice: string | null }) {
  return (
    <>
      {error && <Alert variant="destructive">{error}</Alert>}
      {notice && (
        <p role="status" className="text-sm leading-relaxed text-ink-2">
          {notice}
        </p>
      )}
    </>
  );
}

function InvitationJoining({
  accepting,
  error,
  notice,
}: {
  accepting: boolean;
  error: string | null;
  notice: string | null;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <p role="status" className="text-sm text-ink-2">
        {accepting ? t("Joining the workspace…") : t("Accepting your invitation…")}
      </p>
      <InvitationMessages error={error} notice={notice} />
    </div>
  );
}

function InvitationJoined({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <p role="status" className="text-sm text-ink-2">
        {t("You joined the workspace.")}
      </p>
      <Button type="button" className="w-full" onClick={onOpen}>
        {t("Open the workspace")}
        <ArrowRight className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

function InvitationAcceptance(): React.ReactElement {
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const queryClient = useContext(QueryClientContext);
  const [params] = useSearchParamsState();
  const token = params.get("token");
  const { isSignedIn, refreshSession, setWorkspaceId, user } = useMediasAuth();
  const scope = useSessionScope();
  const preview = useInvitationPreview(token);
  const accept = useAcceptWorkspaceInvitation(scope);
  const acceptInvitation = accept.mutate;
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const acceptStarted = useRef(false);
  const [focused, setFocused] = useState("");
  const stageRoom = useStageRoom();

  const status = preview.data?.status;
  const pending = status === "pending";

  useEffect(() => {
    if (!isSignedIn || !token || !pending || acceptStarted.current) return;
    acceptStarted.current = true;
    acceptInvitation(token, {
      onError: (cause) => {
        acceptStarted.current = false;
        if (apiErrorCode(cause) === "email_verification_required") {
          setNotice(t("Verify your email address, then return to this page to join."));
        } else {
          setError(userFacingErrorMessage(cause, language));
        }
      },
      onSuccess: (result) => {
        if (user?.id) handoffWorkspaceSelection(user.id, result.workspace.id);
        setWorkspaceId(result.workspace.id);
        if (queryClient) clearQueryCacheForCredentialTransition(queryClient);
        setAccepted(true);
        void refreshSession();
      },
    });
  }, [
    acceptInvitation,
    isSignedIn,
    language,
    pending,
    queryClient,
    refreshSession,
    setWorkspaceId,
    t,
    token,
    user?.id,
  ]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || !preview.data) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await authClient.signUpEmail({
        email: preview.data.email,
        invitationToken: token,
        name: name.trim(),
        password,
      });
      setPassword("");
      if (result.token) {
        if (queryClient) clearQueryCacheForCredentialTransition(queryClient);
        await refreshSession();
        setNotice(t("Account created. Joining the workspace…"));
      } else {
        setNotice(
          t(
            "Check your email to verify your address. Membership activates automatically after verification.",
          ),
        );
      }
    } catch (cause) {
      setError(errorMessage(cause, t("The account could not be created.")));
    } finally {
      setBusy(false);
    }
  };

  const redirect = token
    ? `/sign-in?redirect=${encodeURIComponent(`/invitations/accept?token=${token}`)}`
    : "/sign-in";

  return (
    <StandalonePage
      className={stageRoom ? undefined : "sm:py-6"}
      stage={
        stageRoom && (
          <InvitationStage
            typedName={name}
            focusedName={focused === "invite-name"}
            invitation={preview.data}
            user={user}
          />
        )
      }
    >
      <div
        className="flex w-full max-w-md justify-center"
        onFocus={(event) => setFocused(event.target.id)}
      >
        <StandalonePanel size="md" {...(preview.data && invitationHeading(t, preview.data))}>
          {!token ? (
            <Alert variant="destructive">{t("This invitation link is missing its token.")}</Alert>
          ) : preview.isPending && isInvitationToken(token) ? (
            <MeasuredSkeleton
              label={t("Checking invitation…")}
              sample={<InvitationSample signedIn={isSignedIn} />}
            />
          ) : preview.error || !preview.data ? (
            <Alert variant="destructive">
              {t("This invitation is invalid, expired, or already used.")}
            </Alert>
          ) : accepted ? (
            <InvitationJoined onOpen={() => void navigate({ href: "/posts", replace: true })} />
          ) : !pending ? (
            <Alert variant="destructive">
              {t("This invitation is no longer pending. Ask an administrator to resend it.")}
            </Alert>
          ) : isSignedIn ? (
            <InvitationJoining accepting={accept.isPending} error={error} notice={notice} />
          ) : (
            <InvitationSignUp
              busy={busy}
              disabled={busy || Boolean(notice)}
              email={preview.data.email}
              name={name}
              onName={setName}
              onPassword={setPassword}
              onSubmit={(event) => void submit(event)}
              password={password}
              signInTo={redirect}
            >
              <InvitationMessages error={error} notice={notice} />
            </InvitationSignUp>
          )}
        </StandalonePanel>
      </div>
    </StandalonePage>
  );
}
