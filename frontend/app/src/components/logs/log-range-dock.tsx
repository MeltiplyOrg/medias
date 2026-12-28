import { CalendarRange } from "lucide-react";
import { Button } from "@medias/ui/button";
import { DynamicIslandMagnet } from "@medias/ui/dynamic-island";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { cn } from "@medias/ui/utils";

import { IslandAction, PageIsland } from "@/components/layout/page-island";
import { useI18n } from "@/lib/i18n";
import type { LogRangePreset } from "./log-filter-types";
import { LOG_RANGES, logRangeLabel } from "./log-filters";

const RANGE_IDS = LOG_RANGES.map((range) => range.id);

function LiveToggle({
  enabled,
  paused,
  unavailable,
  onToggle,
}: {
  enabled: boolean;
  paused: boolean;
  unavailable: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  return (
    <DynamicIslandMagnet>
      <Button
        type="button"
        variant={enabled ? "island-tint" : "island"}
        aria-pressed={enabled}
        aria-label={t("Live")}
        disabled={unavailable}
        title={unavailable ? t("Live tail is unavailable when sorted by duration.") : undefined}
        onClick={onToggle}
        className="h-7 px-3 text-xs font-semibold pointer-coarse:min-h-11"
      >
        <span data-magnet-label="" className="inline-flex items-center gap-1.5">
          <span
            className={cn(
              "size-2 rounded-full transition-colors motion-reduce:transition-none",
              enabled ? "bg-green" : paused ? "bg-orange" : "bg-island-ink/45",
            )}
            aria-hidden="true"
          />
          {paused ? t("Paused") : t("Live")}
        </span>
      </Button>
      {paused && (
        <span role="status" className="sr-only">
          {t("Live tail paused after inactivity.")}
        </span>
      )}
    </DynamicIslandMagnet>
  );
}

export function LogRangeDock({
  range,
  zoomed,
  onRangeChange,
  liveEnabled,
  livePaused,
  liveUnavailable,
  onToggleLive,
}: {
  range: LogRangePreset;
  zoomed: boolean;
  onRangeChange: (range: LogRangePreset) => void;
  liveEnabled: boolean;
  livePaused: boolean;
  liveUnavailable: boolean;
  onToggleLive: () => void;
}) {
  const { t } = useI18n();
  return (
    <PageIsland>
      <SegmentedControl<LogRangePreset | "">
        tone="island"
        className="max-sm:hidden"
        options={RANGE_IDS}
        value={zoomed ? "" : range}
        onChange={(next) => next && onRangeChange(next)}
        label={t("Time range")}
        renderOption={(option) =>
          option && (
            <>
              <span aria-hidden="true">{option.toUpperCase()}</span>
              <span className="sr-only">{logRangeLabel(option, t)}</span>
            </>
          )
        }
      />
      <span className="sm:hidden">
        <IslandAction
          icon={CalendarRange}
          label={zoomed ? t("Custom") : range.toUpperCase()}
          choices={RANGE_IDS.map((id) => ({
            id,
            label: logRangeLabel(id, t),
            onSelect: () => onRangeChange(id),
          }))}
        />
      </span>
      <LiveToggle
        enabled={liveEnabled}
        paused={livePaused}
        unavailable={liveUnavailable}
        onToggle={onToggleLive}
      />
    </PageIsland>
  );
}
