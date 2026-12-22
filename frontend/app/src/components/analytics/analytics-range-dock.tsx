import { SegmentedControl } from "@medias/ui/segmented-control";
import { PageIsland } from "@/components/layout/page-island";
import { useI18n } from "@/lib/i18n";
import type { AnalyticsRangePreset } from "@/types";
import { analyticsRangeLabel } from "./analytics-toolbar";

const RANGE_OPTIONS: readonly AnalyticsRangePreset[] = ["7d", "30d", "90d", "366d"];

export function AnalyticsRangeDock({
  range,
  onRangeChange,
}: {
  range: AnalyticsRangePreset;
  onRangeChange: (range: AnalyticsRangePreset) => void;
}) {
  const { t } = useI18n();
  const short: Record<AnalyticsRangePreset, string> = {
    "7d": t("7D"),
    "30d": t("30D"),
    "90d": t("90D"),
    "366d": t("12M"),
  };
  return (
    <PageIsland>
      <SegmentedControl
        tone="island"
        options={RANGE_OPTIONS}
        value={range}
        onChange={(next) => onRangeChange(next)}
        label={t("Range")}
        renderOption={(option) => (
          <>
            <span aria-hidden="true">{short[option]}</span>
            <span className="sr-only">{analyticsRangeLabel(option, t)}</span>
          </>
        )}
      />
    </PageIsland>
  );
}
