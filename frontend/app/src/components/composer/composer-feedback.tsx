import { useState, type ReactNode } from "react";
import { AlertCircle, X } from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { MorphingText } from "@medias/ui/morphing-text";
import { useSessionScope } from "@/hooks/use-session-scope";
import { getPost } from "@/lib/api";
import { runQueryEffect } from "@/lib/effect";
import { userFacingErrorMessage } from "@/lib/frontend-errors";
import { useI18n } from "@/lib/i18n";
import { rebaseProfileCopyRevisions, type ProfileCopyProgress } from "./profile-copies";
import type { PublishMode } from "./composer-content";
import type { ComposerState } from "./use-composer-state";

function ErrorAlert({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive" className="items-center">
      <AlertCircle className="size-4 shrink-0" />
      {children}
    </Alert>
  );
}

function DismissButton({ className, onClick }: { className: string; onClick: () => void }) {
  const { t } = useI18n();
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onClick}
      aria-label={t("Dismiss")}
      className={className}
    >
      <X className="size-4" />
    </Button>
  );
}

function ValidationErrorList({ errors, onDismiss }: { errors: string[]; onDismiss: () => void }) {
  const { t } = useI18n();
  const occurrences = new Map<string, number>();
  const rows = errors.map((message) => {
    const occurrence = (occurrences.get(message) ?? 0) + 1;
    occurrences.set(message, occurrence);
    return { key: `${message}#${occurrence}`, message };
  });
  return (
    <Alert variant="destructive" className="flex-col items-start">
      <div className="flex items-center gap-2 font-semibold">
        <AlertCircle className="size-4 shrink-0" />
        {t("Please fix the following before submitting:")}
      </div>
      <ul className="list-disc pl-6 flex flex-col gap-0.5">
        {rows.map((row) => (
          <li key={row.key}>{row.message}</li>
        ))}
      </ul>
      <DismissButton className="self-end text-red hover:bg-red/20" onClick={onDismiss} />
    </Alert>
  );
}

function ProfileProgressList({
  entries,
  profileNames,
  publishMode,
}: {
  entries: readonly ProfileCopyProgress[];
  profileNames: ReadonlyMap<string, string>;
  publishMode: PublishMode;
}) {
  const { t, language } = useI18n();
  const phaseText = ({ phase, error }: ProfileCopyProgress) => {
    if (phase === "failed") return userFacingErrorMessage(error, language);
    if (phase === "scheduled") return publishMode === "schedule" ? t("Scheduled") : t("Queued");
    if (phase === "saved") return t("Draft saved");
    return phase === "media" ? t("Preparing profile media…") : t("Saving…");
  };
  return (
    <ul
      className="space-y-1 text-xs text-ink-2"
      aria-label={t("Brand Profile progress")}
      aria-live="polite"
    >
      {entries.map((progress) => {
        const label = phaseText(progress);
        return (
          <li key={progress.profileId}>
            {profileNames.get(progress.profileId) ?? t("Unknown profile")}
            {": "}
            {progress.phase === "failed" ? (
              label
            ) : (
              <MorphingText value={label} locale={language} morphDigits={false} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function RevisionConflictAlert({ state }: { state: ComposerState }) {
  const { identity, outcome, forcePostHydrationRef } = state;
  const { t } = useI18n();
  const scope = useSessionScope();
  const [isReloading, setIsReloading] = useState(false);

  const reloadLatest = async () => {
    setIsReloading(true);
    try {
      const result = await identity.postQuery.refetch();
      const latest = result.data;
      if (!latest) return;
      await rebaseProfileCopyRevisions(outcome.profileCopiesRef.current, (copyPostId) =>
        copyPostId === latest.id
          ? Promise.resolve(latest)
          : runQueryEffect(getPost(scope.workspaceId, copyPostId)),
      );
      identity.setRevision(latest.revision);
      forcePostHydrationRef.current = true;
      identity.setHydratedPostId(null);
      outcome.setRevisionConflict(false);
    } finally {
      setIsReloading(false);
    }
  };

  return (
    <Alert variant="destructive" className="flex-col items-start">
      <div className="flex items-center gap-2 font-semibold">
        <AlertCircle className="size-4 shrink-0" />
        {t("This post changed since you opened it.")}
      </div>
      <p>
        {t(
          "Your current edits are still here. Keep editing to preserve them while you copy or reconcile changes, or reload the latest version and discard your unsaved edits.",
        )}
      </p>
      <div className="flex flex-wrap gap-2 self-end">
        <Button
          type="button"
          variant="outline"
          disabled={isReloading}
          onClick={() => outcome.setRevisionConflict(false)}
        >
          {t("Keep editing")}
        </Button>
        <Button type="button" disabled={isReloading} onClick={() => void reloadLatest()}>
          {isReloading ? t("Reloading…") : t("Reload latest and discard edits")}
        </Button>
      </div>
    </Alert>
  );
}

export function ComposerFeedback(state: ComposerState & { profileMismatch: boolean }) {
  const { identity, outcome, schedule, profileMismatch } = state;
  const { t, language } = useI18n();
  const { ownerProfileId, profileNames, postQuery } = identity;
  const { errorMessage, validationErrors, profileProgress } = outcome;
  return (
    <div className="flex flex-col gap-3 pt-3 empty:hidden sm:pt-4">
      {ownerProfileId === null && (
        <Alert variant="info" className="items-center @4xl:hidden">
          <AlertCircle className="size-4 shrink-0" />
          <div className="flex-1">
            {t("Choose a Brand Profile to compose, schedule, or publish.")}
          </div>
        </Alert>
      )}
      {profileMismatch && (
        <ErrorAlert>
          <div className="flex-1">
            {t("This post belongs to {name}. Switch to that Brand Profile to edit it.", {
              name:
                profileNames.get(postQuery.data?.brand_profile_id ?? "") ??
                t("another Brand Profile"),
            })}
          </div>
        </ErrorAlert>
      )}
      {postQuery.error && (
        <ErrorAlert>
          <div className="flex-1">
            <span className="font-semibold">{t("Could not load post")}:</span>{" "}
            {userFacingErrorMessage(postQuery.error, language)}
          </div>
        </ErrorAlert>
      )}

      {outcome.revisionConflict && <RevisionConflictAlert state={state} />}
      {errorMessage && (
        <ErrorAlert>
          <div className="flex-1">
            <span className="font-semibold">{t("Submission Error")}:</span> {errorMessage}
          </div>
          <DismissButton
            className="text-red hover:bg-red/20"
            onClick={() => outcome.setErrorMessage(null)}
          />
        </ErrorAlert>
      )}

      {validationErrors.length > 0 && (
        <ValidationErrorList
          errors={validationErrors}
          onDismiss={() => outcome.setValidationErrors([])}
        />
      )}
      {profileProgress.length > 0 && (
        <ProfileProgressList
          entries={profileProgress}
          profileNames={profileNames}
          publishMode={schedule.publishMode}
        />
      )}
    </div>
  );
}
