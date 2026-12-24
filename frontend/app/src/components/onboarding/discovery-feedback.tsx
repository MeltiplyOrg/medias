import { errorMessage } from "@medias/domain";
import { useState } from "react";
import { Button } from "@medias/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@medias/ui/select";
import { StatusPill } from "@medias/ui/status-pill";
import {
  DISCOVERY_SOURCES,
  isDiscoverySource,
  discoverySourceLabel,
} from "@/components/settings/reporting-disclosure";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import { useReportingFeedback, useSubmitReportingFeedback } from "@/lib/queries";
import type { DiscoverySource, ReportingFeedback } from "@/types";

function feedbackStatus(t: (message: string) => string, feedback: ReportingFeedback): string {
  if (feedback.delivery_status === "delivered") return t("PostHog accepted your answer.");
  if (feedback.delivery_status === "pending")
    return t("Queued to send. Receipt is not confirmed yet.");
  if (feedback.discovery_source === "prefer_not_to_say")
    return t("Saved on this installation. Nothing was sent.");
  return t("Saved on this installation, but no report was queued.");
}

function FeedbackIntro({ destinationConfigured }: { destinationConfigured: boolean }) {
  const { t } = useI18n();
  return (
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
  );
}

function FeedbackReceipt({ feedback }: { feedback: ReportingFeedback }) {
  const { t } = useI18n();
  const delivered = feedback.delivery_status === "delivered";
  return (
    <p role="status" className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
      <StatusPill tone={delivered ? "green" : "neutral"} dot={false}>
        {delivered ? t("Confirmed") : feedback.shared ? t("Shared") : t("Not sent")}
      </StatusPill>
      {feedbackStatus(t, feedback)}
    </p>
  );
}

export function DiscoveryFeedback({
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
      <FeedbackIntro destinationConfigured={destinationConfigured} />
      {feedback ? (
        <FeedbackReceipt feedback={feedback} />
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
