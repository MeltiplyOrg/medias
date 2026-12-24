import { errorMessage } from "@medias/domain";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { StandalonePage, StandalonePanel } from "@medias/ui/standalone-page";
import { ReportWindow } from "@/components/stage/report-window";
import { SetupProgress } from "@/components/stage/setup-progress";
import { useStageRoom } from "@/components/stage/use-stage-room";
import { WorkspaceStage, type StageView } from "@/components/stage/workspace-stage";
import {
  ReportingCategoryRows,
  ReportingDisclosure,
  draftChoices,
  type ReportingChoices,
} from "@/components/settings/reporting-disclosure";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import {
  useCompleteOnboarding,
  useReportingPolicy,
  useSaveOnboarding,
  useUpdateReportingPreferences,
} from "@/lib/queries";
import type { OnboardingProgress } from "@/types";
import { DiscoveryFeedback } from "./discovery-feedback";
import { ReadyScreen } from "./ready-screen";

type WizardStep = "improvement" | "ready";

function ImprovementScreen({
  advancing,
  choiceOverride,
  onChoices,
  onContinue,
}: {
  advancing: boolean;
  choiceOverride: ReportingChoices | null;
  onChoices: (choices: ReportingChoices | null) => void;
  onContinue: () => void;
}): React.ReactElement {
  const { t } = useI18n();
  const scope = useSessionScope();
  const policy = useReportingPolicy(scope);
  const savePreferences = useUpdateReportingPreferences(scope);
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
      onChoices(null);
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
          onChange={onChoices}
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
  const { workspaceName, user } = useWorkspace();
  const policy = useReportingPolicy(scope);
  const [choiceOverride, setChoiceOverride] = useState<ReportingChoices | null>(null);
  const [preview, setPreview] = useState<StageView | null>(null);
  const stageRoom = useStageRoom();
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

  const reporting = step === "improvement";
  const account = { name: user?.name ?? "", email: user?.email ?? "" };

  return (
    <StandalonePage
      stage={
        stageRoom && (
          <WorkspaceStage
            spot={reporting ? "report" : preview && "view"}
            workspace={workspaceName ?? t("Workspace")}
            account={account}
            view={preview ?? "posts"}
            covered={reporting}
          >
            {reporting && <ReportWindow choices={draftChoices(choiceOverride, policy.data)} />}
          </WorkspaceStage>
        )
      }
    >
      <StandalonePanel
        key={step}
        size="lg"
        titleRef={headingRef}
        eyebrow={<SetupProgress path="owner" current={reporting ? 3 : 4} />}
        title={step === "improvement" ? t("Help improve Medias") : t("You're ready")}
        description={
          step === "improvement"
            ? t("Nothing is sent until you save an enabled choice.")
            : t("Neither setup step is required.")
        }
      >
        {error && <Alert variant="destructive">{error}</Alert>}
        {step === "improvement" ? (
          <ImprovementScreen
            advancing={saveProgress.isPending}
            choiceOverride={choiceOverride}
            onChoices={setChoiceOverride}
            onContinue={() => void advance()}
          />
        ) : (
          <ReadyScreen
            onPreview={setPreview}
            onDone={(destination) => void finish(destination)}
            pending={complete.isPending}
          />
        )}
      </StandalonePanel>
    </StandalonePage>
  );
}
