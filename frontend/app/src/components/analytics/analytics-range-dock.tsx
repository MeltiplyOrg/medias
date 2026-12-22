import { useContext, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { IslandContext } from "@/components/layout/island-context";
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
  const island = useContext(IslandContext);
  const claim = island?.claim;
  useLayoutEffect(() => claim?.("page"), [claim]);
  const short: Record<AnalyticsRangePreset, string> = {
    "7d": t("7D"),
    "30d": t("30D"),
    "90d": t("90D"),
    "366d": t("12M"),
  };
  const content = (
    <div className="p-1.5">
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
    </div>
  );
  if (!island) return content;
  const slot = island.slots.page;
  return slot ? createPortal(content, slot) : null;
}
