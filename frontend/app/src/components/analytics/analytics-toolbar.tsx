import { isPlatform } from "@medias/domain";
import { FilterSelect } from "@medias/ui/select";
import { TopToolbarFilters } from "@/components/layout/top-toolbar";
import { TopToolbarButton } from "@/components/primitives/top-toolbar-button";
import {
  BrandProfileSelect,
  brandProfileFilterLabel,
} from "@/components/workspace/brand-profile-select";
import { platformDisplayName } from "@/lib/platforms";
import { useI18n } from "@/lib/i18n";
import { ANALYTICS_FORMATS, isAnalyticsFormat } from "./analytics-helpers";
import type {
  AnalyticsFormat,
  AnalyticsMetric,
  AnalyticsRangePreset,
  BrandProfile,
  Platform,
  PlatformAccount,
} from "@/types";

const RANGE_LABELS: Record<AnalyticsRangePreset, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  "366d": "Last 12 months",
};

const FORMAT_LABELS: Record<AnalyticsFormat, string> = {
  carousel: "Carousel",
  image: "Image",
  text: "Text",
  video: "Video",
};

const METRIC_LABELS: Record<AnalyticsMetric, string> = {
  comments: "Comments",
  likes: "Likes",
  shares: "Shares",
  views: "Views",
};

export function analyticsRangeLabel(
  range: AnalyticsRangePreset,
  t: (message: string) => string,
): string {
  return t(RANGE_LABELS[range]);
}

export function analyticsMetricLabel(metric: AnalyticsMetric, t: (message: string) => string) {
  return t(METRIC_LABELS[metric]);
}

export function analyticsFormatLabel(format: AnalyticsFormat, t: (message: string) => string) {
  return t(FORMAT_LABELS[format]);
}

export interface AnalyticsFiltersProps {
  accounts: readonly PlatformAccount[];
  brandProfiles: BrandProfile[];
  selectedBrandProfileId: string | null;
  onBrandProfileChange: (brandProfileId: string | null) => void;
  onResetFilters: () => void;
  platforms: readonly Platform[];
  selectedAccountId: string | undefined;
  selectedFormat: AnalyticsFormat | undefined;
  selectedPlatform: Platform | undefined;
  onAccountChange: (accountId: string | undefined) => void;
  onFormatChange: (format: AnalyticsFormat | undefined) => void;
  onPlatformChange: (platform: Platform | undefined) => void;
}

export function AnalyticsFilters({
  accounts,
  brandProfiles,
  selectedBrandProfileId,
  onBrandProfileChange,
  onResetFilters,
  platforms,
  selectedAccountId,
  selectedFormat,
  selectedPlatform,
  onAccountChange,
  onFormatChange,
  onPlatformChange,
}: AnalyticsFiltersProps): React.ReactElement {
  const { t } = useI18n();
  const accountOptions = selectedPlatform
    ? accounts.filter((account) => account.platform === selectedPlatform)
    : accounts;
  const selectedAccount = accounts.find((account) => account.id === selectedAccountId);
  const accountLabel = selectedAccount
    ? (selectedAccount.display_name ?? selectedAccount.platform_user_id)
    : t("Account");
  const profileLabel = brandProfileFilterLabel(selectedBrandProfileId, brandProfiles, t);
  const activeCount =
    Number(selectedBrandProfileId !== null) +
    Number(selectedPlatform !== undefined) +
    Number(selectedAccountId !== undefined) +
    Number(selectedFormat !== undefined);
  return (
    <TopToolbarFilters
      activeCount={activeCount}
      onClearAll={onResetFilters}
      fields={[
        {
          id: "brandProfile",
          label: t("Brand Profile"),
          control: (
            <BrandProfileSelect
              value={selectedBrandProfileId ?? "all"}
              onValueChange={(id) => onBrandProfileChange(id === "all" ? null : id)}
              brandProfiles={brandProfiles}
              label={t("Brand Profile")}
              trigger={<TopToolbarButton label={profileLabel} className="w-full" />}
            />
          ),
        },
        {
          id: "platform",
          label: t("Platform"),
          control: (
            <FilterSelect
              value={selectedPlatform ?? "all"}
              onValueChange={(value) =>
                onPlatformChange(
                  value === "all" ? undefined : isPlatform(value) ? value : undefined,
                )
              }
              aggregateOption={{ value: "all", label: t("All platforms") }}
              options={platforms.map((platform) => ({
                value: platform,
                label: platformDisplayName(platform),
              }))}
              ariaLabel={t("Platform")}
              disabled={platforms.length === 0}
              trigger={
                <TopToolbarButton
                  label={
                    selectedPlatform ? platformDisplayName(selectedPlatform) : t("All platforms")
                  }
                  className="w-full"
                />
              }
            />
          ),
        },
        {
          id: "account",
          label: t("Account"),
          control: (
            <FilterSelect
              value={selectedAccountId ?? "all"}
              onValueChange={(value) => onAccountChange(value === "all" ? undefined : value)}
              aggregateOption={{ value: "all", label: t("All accounts") }}
              options={accountOptions.map((account) => ({
                value: account.id,
                label: account.display_name ?? account.platform_user_id,
              }))}
              ariaLabel={t("Account")}
              trigger={
                <TopToolbarButton
                  label={selectedAccountId ? accountLabel : t("All accounts")}
                  className="w-full"
                />
              }
            />
          ),
        },
        {
          id: "format",
          label: t("Format"),
          control: (
            <FilterSelect
              value={selectedFormat ?? "all"}
              onValueChange={(value) =>
                onFormatChange(
                  value === "all" ? undefined : isAnalyticsFormat(value) ? value : undefined,
                )
              }
              aggregateOption={{ value: "all", label: t("All formats") }}
              options={ANALYTICS_FORMATS.map((format) => ({
                value: format,
                label: analyticsFormatLabel(format, t),
              }))}
              ariaLabel={t("Format")}
              trigger={
                <TopToolbarButton
                  label={
                    selectedFormat ? analyticsFormatLabel(selectedFormat, t) : t("All formats")
                  }
                  className="w-full"
                />
              }
            />
          ),
        },
      ]}
    />
  );
}
