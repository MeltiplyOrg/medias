import { errorMessage } from "@medias/domain";
import { useState } from "react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { MorphingText } from "@medias/ui/morphing-text";
import { SectionCard } from "@medias/ui/section-card";
import { toast } from "@medias/ui/toast";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import { useReportingPolicy, useUpdateReportingPreferences } from "@/lib/queries";

import {
  ReportingCategoryRows,
  ReportingDisclosure,
  type ReportingChoices,
} from "./reporting-disclosure";

export function ReportingSettings(): React.ReactElement {
  const { t, language } = useI18n();
  const { isInstallationOwner } = useWorkspace();
  const scope = useSessionScope();
  const policy = useReportingPolicy(scope);
  const save = useUpdateReportingPreferences(scope);
  const [choiceOverride, setChoiceOverride] = useState<ReportingChoices | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stored = policy.data;
  const usage = choiceOverride?.usage ?? stored?.categories.usage.requested ?? false;
  const diagnostics =
    choiceOverride?.diagnostics ?? stored?.categories.diagnostics.requested ?? false;
  const canChange = isInstallationOwner && stored?.owner_can_change === true;
  const dirty =
    stored !== undefined &&
    (stored.categories.usage.requested !== usage ||
      stored.categories.diagnostics.requested !== diagnostics);

  const run = async () => {
    setError(null);
    try {
      await save.mutateAsync({ diagnostics, usage });
      setChoiceOverride(null);
      toast(t("Improvement reporting"), {
        description: t("Confirmed"),
        variant: "success",
      });
    } catch (cause) {
      setError(errorMessage(cause, t("Your choices could not be saved. Try again.")));
    }
  };

  if (policy.isPending)
    return (
      <MeasuredSkeleton
        label={t("Loading…")}
        sample={
          <div className="h-128 rounded-card border border-line-soft bg-surface p-5">
            <span className="block h-4 w-48 rounded-chip bg-muted" />
            <span className="mt-3 block h-3 w-72 max-w-full rounded-chip bg-muted" />
            <span className="mt-8 block h-16 rounded-control bg-muted" />
            <span className="mt-6 block h-24 rounded-control bg-muted" />
          </div>
        }
      />
    );

  return (
    <SectionCard
      aria-label={t("Privacy and improvement reporting")}
      title={t("Improvement reporting")}
      description={
        isInstallationOwner
          ? t(
              "You are the Installation Owner, so you decide what this installation shares. Both reports start off.",
            )
          : t(
              "The Installation Owner decides what this installation shares. You can review the choice and its current effect here.",
            )
      }
      footer={
        canChange && (
          <Button type="button" disabled={!dirty || save.isPending} onClick={() => void run()}>
            <MorphingText
              value={save.isPending ? t("Saving…") : t("Save reporting choices")}
              locale={language}
              morphDigits={false}
            />
          </Button>
        )
      }
    >
      {error && <Alert variant="destructive">{error}</Alert>}
      {policy.error && (
        <Alert variant="destructive">
          {t("The reporting policy could not be read, so nothing is sent.")}
        </Alert>
      )}
      <ReportingCategoryRows
        idPrefix="reporting"
        choices={{ diagnostics, usage }}
        disabled={!canChange || save.isPending}
        policy={stored ?? null}
        onChange={setChoiceOverride}
      />
      <ReportingDisclosure policy={stored ?? null} className="border-t border-line-soft pt-4" />
    </SectionCard>
  );
}
