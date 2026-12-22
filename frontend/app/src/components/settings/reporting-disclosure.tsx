import { Alert } from "@medias/ui/alert";
import { SettingList, SettingRow } from "@medias/ui/section-card";
import { StatusPill } from "@medias/ui/status-pill";
import { Switch } from "@medias/ui/switch";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import type { DiscoverySource, ReportingCategoryStatus, ReportingPolicy } from "@/types";

export const DISCOVERY_SOURCES: readonly DiscoverySource[] = [
  "github",
  "search_engine",
  "social_media",
  "video",
  "article_newsletter",
  "friend_word_of_mouth",
  "ai_assistant",
  "other",
  "prefer_not_to_say",
];

export type ReportingChoices = Record<"usage" | "diagnostics", boolean>;

export function draftChoices(
  override: ReportingChoices | null,
  stored: ReportingPolicy | undefined,
) {
  const usage = override?.usage ?? stored?.categories.usage.requested ?? false;
  const diagnostics = override?.diagnostics ?? stored?.categories.diagnostics.requested ?? false;
  const dirty =
    stored !== undefined &&
    (stored.categories.usage.requested !== usage ||
      stored.categories.diagnostics.requested !== diagnostics);
  return { usage, diagnostics, dirty };
}

export function isDiscoverySource(value: string): value is DiscoverySource {
  return DISCOVERY_SOURCES.some((source) => source === value);
}

export function discoverySourceLabel(t: (message: string) => string, source: DiscoverySource) {
  const labels: Record<DiscoverySource, string> = {
    article_newsletter: t("Article or newsletter"),
    ai_assistant: t("ChatGPT or another AI assistant"),
    friend_word_of_mouth: t("Friend or word of mouth"),
    github: t("GitHub"),
    other: t("Other"),
    prefer_not_to_say: t("Prefer not to say"),
    search_engine: t("Search engine"),
    social_media: t("Social media"),
    video: t("Video"),
  };
  return labels[source] ?? t("Other");
}

function categoryReason(t: (message: string) => string, status: ReportingCategoryStatus) {
  switch (status.reason) {
    case "enabled":
      return t("Sending while enabled.");
    case "operator_disabled":
      return t("The deployment operator has turned reporting off.");
    case "destination_unavailable":
      return t("This deployment has no reporting destination configured.");
    case "preference_unavailable":
      return t("The saved choice could not be read, so nothing is sent.");
    case "not_requested":
      return t("Not enabled.");
  }
}

function reportingCategoryDescriptions(t: (message: string) => string) {
  return {
    diagnostics: t(
      "Unexpected application failures with the operation category, app version, and sanitized release locations. Expected Provider conditions — expired authorization, rate limits, quotas, timeouts, and unconfirmed outcomes — are reported separately with their class, so they never mix with application defects. No message text, content, name, or identifier is included.",
    ),
    usage: t(
      "Daily totals only: connected Channels by platform, successful Posts and Distributions, and the latest stored views, reactions, comments, and shares.",
    ),
  } as const;
}

export function ReportingCategoryRows({
  idPrefix,
  choices,
  disabled,
  policy,
  onChange,
}: {
  idPrefix: string;
  choices: ReportingChoices;
  disabled: boolean;
  policy: ReportingPolicy | null;
  onChange: (choices: ReportingChoices) => void;
}): React.ReactElement {
  const { t } = useI18n();
  const descriptions = reportingCategoryDescriptions(t);
  const labels = { usage: t("Usage statistics"), diagnostics: t("Diagnostic reports") };
  return (
    <SettingList>
      {(["usage", "diagnostics"] as const).map((category) => {
        const id = `${idPrefix}-${category}`;
        const status = policy?.categories[category] ?? null;
        return (
          <SettingRow
            key={category}
            htmlFor={id}
            label={labels[category]}
            description={descriptions[category]}
            control={
              <Switch
                id={id}
                checked={choices[category]}
                onCheckedChange={(checked) => onChange({ ...choices, [category]: checked })}
                disabled={disabled}
                aria-describedby={`${id}-help`}
              />
            }
          >
            {status && (
              <div className="flex flex-wrap items-center gap-2 pt-2 text-xs text-ink-2">
                <StatusPill tone={status.effective ? "green" : "neutral"}>
                  {status.requested ? t("Requested") : t("Not requested")}
                </StatusPill>
                <StatusPill tone={status.effective ? "green" : "neutral"} dot={false}>
                  {status.effective ? t("Sending") : t("Not sending")}
                </StatusPill>
                <span>{categoryReason(t, status)}</span>
              </div>
            )}
          </SettingRow>
        );
      })}
    </SettingList>
  );
}

export function ReportingDisclosure({
  policy,
  className,
}: {
  policy: ReportingPolicy | null;
  className?: string;
}): React.ReactElement {
  const { t } = useI18n();
  return (
    <div className={cn("space-y-3", className)}>
      {policy?.destination_configured && (
        <p className="text-xs leading-relaxed text-ink-2">
          {t(
            "Reports go to PostHog Cloud, operated by the Medias maintainer. Participating installations share one random installation identifier, so reports can be linked over time: they are pseudonymous, not completely anonymous.",
          )}
        </p>
      )}
      <p className="text-xs leading-relaxed text-ink-2">
        {t(
          "Names, email addresses, Workspace names, Channel usernames, content, and credentials are never included. Neither category is required, and each can be changed later in Settings.",
        )}
      </p>
      {policy?.installation_reporting_id && (
        <div className="space-y-1">
          <p className="wrap-anywhere text-xs leading-relaxed text-ink-3">
            {t("Installation reporting identifier: {id}", {
              id: policy.installation_reporting_id,
            })}
          </p>
          <p className="text-xs leading-relaxed text-ink-3">
            {t(
              "This random identifier is created only when reporting can send, is visible only to the Installation Owner, and is kept if reporting is later turned off so the installation does not accumulate replacement identifiers. No new reports are sent while reporting is off.",
            )}
          </p>
        </div>
      )}
      {policy?.operator_forced_off && (
        <Alert variant="info">
          {t(
            "The deployment operator has turned reporting off, so neither category can send from this installation.",
          )}
        </Alert>
      )}
      {policy && !policy.destination_configured && (
        <Alert variant="info">
          {t(
            "This deployment has no reporting destination configured, so nothing can be sent yet. Your choices are saved and take effect if a destination is configured.",
          )}
        </Alert>
      )}
    </div>
  );
}
