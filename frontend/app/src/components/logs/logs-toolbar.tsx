import { useMemo } from "react";
import { ChevronDown, Code2, Download, Loader2, RotateCw, X } from "lucide-react";
import { Button } from "@medias/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@medias/ui/select";
import { cn } from "@medias/ui/utils";

import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { useI18n } from "@/lib/i18n";
import type { ActivityLogExportFormat, BrandProfile, PlatformAccount } from "@/types";
import {
  formatLogTimestamp,
  isLogRangePreset,
  LOG_RANGES,
  logRangeLabel,
  type LogFilters,
  type LogTimeWindow,
} from "./log-filters";
import { LogFilterPopover } from "./log-filter-popover";
import { buildFilterPills } from "./log-pills";
import { applyLogSearchDraft } from "./log-search-apply";
import { LogsSearchField } from "./logs-search-field";

export interface LogsToolbarProps {
  filters: LogFilters;
  timeWindow: LogTimeWindow;
  brandProfiles: readonly BrandProfile[];
  channels: readonly PlatformAccount[];
  apiKeys: readonly { id: string; name: string }[];
  apiKeysLoading: boolean;
  canReadAudit: boolean;
  liveEnabled: boolean;
  livePaused: boolean;
  exporting: ActivityLogExportFormat | null;
  refreshing: boolean;
  onChange: (next: LogFilters) => void;
  onReset: () => void;
  onResetZoom: () => void;
  onOpenApi: () => void;
  onToggleLive: () => void;
  onRefresh: () => void;
  onExport: (format: ActivityLogExportFormat) => void;
  onInvalidSearchTokens: (tokens: string[]) => void;
}

function TimeRangeControl({
  filters,
  timeWindow,
  onChange,
  onResetZoom,
}: {
  filters: LogFilters;
  timeWindow: LogTimeWindow;
  onChange: (next: LogFilters) => void;
  onResetZoom: () => void;
}) {
  const { t, language } = useI18n();
  const timeZone = usePublishingTimeZone();
  return (
    <>
      <Select
        value={filters.range}
        onValueChange={(value) => {
          if (isLogRangePreset(value)) onChange({ ...filters, range: value, from: null, to: null });
        }}
      >
        <SelectTrigger className="h-control-sm w-34 text-xs" aria-label={t("Time range")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent aria-label={t("Time range")}>
          {LOG_RANGES.map((range) => (
            <SelectItem key={range.id} value={range.id}>
              {logRangeLabel(range.id, t)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {timeWindow.zoomed && (
        <span className="inline-flex items-center gap-1 rounded-chip border border-accent/30 bg-accent-tint py-1 pl-2 pr-1 text-[11px] text-accent-ink">
          <span className="max-w-52 truncate">
            {t("Zoomed: {range}", {
              range: `${formatLogTimestamp(timeWindow.from, language, timeZone)} – ${formatLogTimestamp(timeWindow.to, language, timeZone)}`,
            })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("Reset zoom")}
            title={t("Reset zoom")}
            onClick={onResetZoom}
            className="size-4 rounded-full p-0 text-accent-ink hover:bg-accent/20"
          >
            <X className="size-3" aria-hidden="true" />
          </Button>
        </span>
      )}
    </>
  );
}

function ExportMenu({
  exporting,
  onExport,
}: {
  exporting: ActivityLogExportFormat | null;
  onExport: (format: ActivityLogExportFormat) => void;
}) {
  const { t } = useI18n();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={exporting !== null}
          aria-label={t("Export logs")}
        >
          {exporting ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="size-3.5" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{t("Export")}</span>
          <ChevronDown className="size-3" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label={t("Export logs")}>
        <DropdownMenuItem onSelect={() => onExport("ndjson")}>
          {t("Export as NDJSON")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onExport("csv")}>{t("Export as CSV")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onExport("json")}>{t("Export as JSON")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function LiveControls({
  liveEnabled,
  livePaused,
  durationSorted,
  onToggleLive,
}: {
  liveEnabled: boolean;
  livePaused: boolean;
  durationSorted: boolean;
  onToggleLive: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <Button
        type="button"
        variant={liveEnabled ? "default" : "outline"}
        size="sm"
        aria-pressed={liveEnabled}
        disabled={durationSorted}
        title={durationSorted ? t("Live tail is unavailable when sorted by duration.") : undefined}
        onClick={onToggleLive}
      >
        <span
          className={cn(
            "size-2 rounded-full",
            liveEnabled ? "live-tail-beat bg-green" : "bg-ink-3",
          )}
          aria-hidden="true"
        />
        {t("Live")}
      </Button>
      {livePaused && (
        <span role="status" className="text-[11px] text-orange">
          {t("Live tail paused after inactivity.")}
        </span>
      )}
    </>
  );
}

function ToolbarActions(props: LogsToolbarProps) {
  const { t } = useI18n();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <TimeRangeControl
        filters={props.filters}
        timeWindow={props.timeWindow}
        onChange={props.onChange}
        onResetZoom={props.onResetZoom}
      />
      <LogFilterPopover
        filters={props.filters}
        canReadAudit={props.canReadAudit}
        brandProfiles={props.brandProfiles}
        channels={props.channels}
        apiKeys={props.apiKeys}
        apiKeysLoading={props.apiKeysLoading}
        onChange={props.onChange}
        onReset={props.onReset}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={props.onOpenApi}
        aria-label={t("Logs API")}
      >
        <Code2 className="size-3.5" aria-hidden="true" />
        {t("API")}
      </Button>
      <LiveControls
        liveEnabled={props.liveEnabled}
        livePaused={props.livePaused}
        durationSorted={props.filters.sort === "duration_desc"}
        onToggleLive={props.onToggleLive}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={props.onRefresh}
        disabled={props.refreshing}
        aria-label={t("Refresh")}
      >
        <RotateCw
          className={cn("size-3.5", props.refreshing && "animate-spin")}
          aria-hidden="true"
        />
        <span className="hidden sm:inline">{t("Refresh")}</span>
      </Button>
      <ExportMenu exporting={props.exporting} onExport={props.onExport} />
    </div>
  );
}

export function LogsToolbar(props: LogsToolbarProps) {
  const { t } = useI18n();
  const { filters, onChange } = props;
  const pills = useMemo(
    () =>
      buildFilterPills({
        filters,
        brandProfiles: props.brandProfiles,
        channels: props.channels,
        apiKeys: props.apiKeys,
        onChange,
      }),
    [filters, onChange, props.apiKeys, props.brandProfiles, props.channels],
  );
  const applyDraft = (draft: string): string => {
    const result = applyLogSearchDraft(draft, {
      filters,
      brandProfiles: props.brandProfiles,
      channels: props.channels,
      apiKeys: props.apiKeys,
      canReadAudit: props.canReadAudit,
      onChange,
    });
    if (result.invalid.length > 0) props.onInvalidSearchTokens(result.invalid);
    return result.draft;
  };
  return (
    <div
      role="toolbar"
      aria-label={t("Log controls")}
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 sm:px-6"
    >
      <LogsSearchField
        key={filters.q}
        initialDraft={filters.q}
        pills={pills}
        hasQuery={filters.q.length > 0}
        onApply={applyDraft}
        onClearQuery={() => {
          if (filters.q) onChange({ ...filters, q: "" });
        }}
      />
      <ToolbarActions {...props} />
    </div>
  );
}
