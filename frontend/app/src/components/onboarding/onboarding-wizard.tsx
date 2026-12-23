import { errorMessage } from "@medias/domain";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Check, Share2, UserRoundPlus } from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@medias/ui/select";
import { StandalonePage, StandalonePanel } from "@medias/ui/standalone-page";
import { StatusPill } from "@medias/ui/status-pill";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import {
  useCompleteOnboarding,
  useReportingFeedback,
  useReportingPolicy,
  useSaveOnboarding,
  useSubmitReportingFeedback,
  useUpdateReportingPreferences,
} from "@/lib/queries";
import {
  DISCOVERY_SOURCES,
  isDiscoverySource,
  discoverySourceLabel,
  ReportingCategoryRows,
  ReportingDisclosure,
  draftChoices,
  type ReportingChoices,
} from "@/components/settings/reporting-disclosure";
import type { DiscoverySource, OnboardingProgress, ReportingFeedback } from "@/types";

type WizardStep = "improvement" | "ready";

function feedbackStatus(t: (message: string) => string, feedback: ReportingFeedback): string {
  if (feedback.delivery_status === "delivered") return t("PostHog accepted your answer.");
  if (feedback.delivery_status === "pending")
    return t("Queued to send. Receipt is not confirmed yet.");
  if (feedback.discovery_source === "prefer_not_to_say")
    return t("Saved on this installation. Nothing was sent.");
  return t("Saved on this installation, but no report was queued.");
}

function ReadyScreen({
  onDone,
  pending,
}: {
  onDone: (destination: string) => void;
  pending: boolean;
}): React.ReactElement {
  const { t } = useI18n();
  return (
    <div className="space-y-3">
      <Button
        type="button"
        size="lg"
        className="h-auto w-full justify-between gap-4 rounded-card px-4 py-3"
        disabled={pending}
        onClick={() => onDone("/channels")}
      >
        <span className="flex items-center gap-1">
          <Share2 className="size-3.5" aria-hidden="true" />
          {pending ? t("Finishing setup…") : t("Connect a Channel")}
        </span>
        <ArrowRight className="size-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-auto w-full justify-between gap-4 rounded-card px-4 py-3"
        disabled={pending}
        onClick={() => onDone("/settings?section=administration")}
      >
        <span className="flex items-center gap-1">
          <UserRoundPlus className="size-3.5" aria-hidden="true" />
          {t("Invite a teammate")}
        </span>
        <ArrowRight className="size-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="lg"
        className="w-full"
        disabled={pending}
        onClick={() => onDone("/posts")}
      >
        {pending ? t("Finishing setup…") : t("Enter the Workspace")}
      </Button>
    </div>
  );
}

function DiscoveryFeedback({
  destinationConfigured,
  onError,
}: {
  destinationConfigured: boolean;
  onError: (message: string | null) => void;
}): React.ReactElement {
  const { t } = useI18n();
  const scope = useSessionScope();
  const answered = useReportingFeedback(scope).data;
  const submitFeedback = useSubmitReportingFeedback(scope);
  const [source, setSource] = useState<DiscoverySource | "">("");
  const feedback =
    answered && (answered.submitted_at !== null || answered.discovery_source !== null)
      ? answered
      : null;

  const share = async () => {
    if (!source) return;
    onError(null);
    try {
      await submitFeedback.mutateAsync({ discoverySource: source });
    } catch (cause) {
      onError(errorMessage(cause, t("Your answer could not be shared. Try again.")));
    }
  };

  return (
    <section
      aria-labelledby="wizard-feedback-heading"
      className="space-y-3 border-t border-line pt-5"
    >
      <div className="space-y-1">
        <h2
          id="wizard-feedback-heading"
          className="text-(length:--font-size-control) font-medium text-ink"
        >
          {t("How did you hear about Medias?")}
        </h2>
        <p className="text-xs leading-relaxed text-ink-2">
          {destinationConfigured
            ? t(
                "Optional. Choosing an answer does nothing on its own; Share feedback sends only your selected answer to PostHog Cloud and does not turn on either report.",
              )
            : t(
                "Optional. Choosing an answer does nothing on its own; because no reporting destination is configured, Share feedback saves only your selected answer on this installation and does not turn on either report.",
              )}
        </p>
      </div>
      {feedback ? (
        <p role="status" className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
          <StatusPill
            tone={feedback.delivery_status === "delivered" ? "green" : "neutral"}
            dot={false}
          >
            {feedback.delivery_status === "delivered"
              ? t("Confirmed")
              : feedback.shared
                ? t("Shared")
                : t("Not sent")}
          </StatusPill>
          {feedbackStatus(t, feedback)}
        </p>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select
            value={source}
            onValueChange={(value) => {
              if (isDiscoverySource(value)) setSource(value);
            }}
            disabled={submitFeedback.isPending}
          >
            <SelectTrigger className="w-full sm:max-w-xs" aria-label={t("Discovery source")}>
              <SelectValue placeholder={t("Select an answer")} />
            </SelectTrigger>
            <SelectContent>
              {DISCOVERY_SOURCES.map((option) => (
                <SelectItem key={option} value={option}>
                  {discoverySourceLabel(t, option)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            disabled={!source || submitFeedback.isPending}
            onClick={() => void share()}
          >
            {submitFeedback.isPending ? t("Sharing…") : t("Share feedback")}
          </Button>
        </div>
      )}
    </section>
  );
}

function ImprovementScreen({
  advancing,
  onContinue,
}: {
  advancing: boolean;
  onContinue: () => void;
}): React.ReactElement {
  const { t } = useI18n();
  const scope = useSessionScope();
  const policy = useReportingPolicy(scope);
  const savePreferences = useUpdateReportingPreferences(scope);
  const [choiceOverride, setChoiceOverride] = useState<ReportingChoices | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stored = policy.data;
  const { usage, diagnostics, dirty } = draftChoices(choiceOverride, stored);
  const pending = savePreferences.isPending || advancing;

  const finish = async (save: boolean) => {
    setError(null);
    if (!save || !dirty) {
      onContinue();
      return;
    }
    try {
      await savePreferences.mutateAsync({ diagnostics, usage });
      setChoiceOverride(null);
      onContinue();
    } catch (cause) {
      setError(errorMessage(cause, t("Your choices could not be saved. Try again.")));
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <Alert variant="destructive" id="wizard-error">
          {error}
        </Alert>
      )}
      <fieldset>
        <legend className="mb-3 text-(length:--font-size-control) font-medium text-ink">
          {t("Usage statistics and diagnostic reports")}
        </legend>
        <ReportingCategoryRows
          idPrefix="wizard"
          choices={{ diagnostics, usage }}
          disabled={pending}
          policy={stored ?? null}
          onChange={setChoiceOverride}
        />
      </fieldset>
      <ReportingDisclosure policy={stored ?? null} />

      <DiscoveryFeedback
        destinationConfigured={stored?.destination_configured === true}
        onError={setError}
      />

      <div className="flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:justify-between">
        <Button type="button" variant="ghost" disabled={pending} onClick={() => void finish(false)}>
          {t("Skip")}
        </Button>
        <Button type="button" disabled={pending} onClick={() => void finish(true)}>
          {pending ? t("Please wait…") : t("Continue")}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

function SetupSteps({ step }: { step: WizardStep }): React.ReactElement {
  const { t } = useI18n();
  return (
    <ol className="flex items-center gap-2 text-xs text-ink-3" aria-label={t("Setup progress")}>
      <li className="flex items-center gap-1">
        <Check className="size-3.5 text-green" aria-hidden="true" />
        {t("Account")}
      </li>
      <li aria-hidden="true">/</li>
      <li aria-current={step === "improvement" ? "step" : undefined}>{t("Improvement choices")}</li>
      <li aria-hidden="true">/</li>
      <li aria-current={step === "ready" ? "step" : undefined}>{t("Finish")}</li>
    </ol>
  );
}

export function OnboardingWizard({
  progress,
}: {
  progress: OnboardingProgress;
}): React.ReactElement {
  const { t } = useI18n();
  const navigate = useNavigate();
  const scope = useSessionScope();
  const complete = useCompleteOnboarding(scope);
  const saveProgress = useSaveOnboarding(scope);
  const [step, setStep] = useState<WizardStep>(progress.step);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const advance = async () => {
    setError(null);
    try {
      await saveProgress.mutateAsync({ step: "ready" });
      setStep("ready");
    } catch (cause) {
      setError(errorMessage(cause, t("Your progress could not be saved. Try again.")));
    }
  };

  const finish = async (destination: string) => {
    setError(null);
    try {
      await complete.mutateAsync({});
      void navigate({ href: destination, replace: true });
    } catch (cause) {
      setError(errorMessage(cause, t("Setup could not be finished. Try again.")));
    }
  };

  return (
    <StandalonePage>
      <StandalonePanel
        key={step}
        size="lg"
        titleRef={headingRef}
        eyebrow={<SetupSteps step={step} />}
        title={step === "improvement" ? t("Help improve Medias") : t("You're ready")}
        description={
          step === "improvement"
            ? t(
                "Both reports are off unless you turn one on. Nothing is sent until you save an enabled choice, and you can change it in Settings.",
              )
            : t(
                "Connect a Channel, invite a teammate, or enter the Workspace now. Neither setup step is required.",
              )
        }
      >
        {error && <Alert variant="destructive">{error}</Alert>}
        {step === "improvement" ? (
          <ImprovementScreen advancing={saveProgress.isPending} onContinue={() => void advance()} />
        ) : (
          <ReadyScreen
            onDone={(destination) => void finish(destination)}
            pending={complete.isPending}
          />
        )}
      </StandalonePanel>
    </StandalonePage>
  );
}
