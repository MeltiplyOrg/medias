import { Code2, Download, FileDown, Loader2, RotateCw } from "lucide-react";
import { Button } from "@medias/ui/button";
import type { MorphPanel } from "@medias/ui/morph-popover";
import { cn } from "@medias/ui/utils";

import { TopToolbar, TopToolbarFilters } from "@/components/layout/top-toolbar";
import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { useI18n } from "@/lib/i18n";
import type { ActivityLogExportFormat } from "@/types";
import { useLogFilterFields, type LogFilterFieldsInput } from "./log-filter-fields";
import { activeLogFilterCount, formatLogTimestamp, type LogTimeWindow } from "./log-filters";
import { buildFilterPills, type FilterPill } from "./log-pills";
import { applyLogSearchDraft } from "./log-search-apply";
import { LogsSearchField } from "./logs-search-field";

export interface LogsToolbarProps extends LogFilterFieldsInput {
  timeWindow: LogTimeWindow;
  exporting: ActivityLogExportFormat | null;
  refreshing: boolean;
  onReset: () => void;
  onResetZoom: () => void;
  onOpenApi: () => void;
  onRefresh: () => void;
  onExport: (format: ActivityLogExportFormat) => void;
  onInvalidSearchTokens: (tokens: string[]) => void;
}

const EXPORT_FORMATS = ["csv", "json", "ndjson"] as const;

function useExportPanel({
  exporting,
  onExport,
  onOpenApi,
}: Pick<LogsToolbarProps, "exporting" | "onExport" | "onOpenApi">): MorphPanel {
  const { t } = useI18n();
  const labels: Record<ActivityLogExportFormat, string> = {
    csv: t("Export as CSV"),
    json: t("Export as JSON"),
    ndjson: t("Export as NDJSON"),
  };
  const row = "w-full justify-start gap-2 text-xs font-normal pointer-coarse:min-h-11";
  return {
    id: "export",
    label: t("Export logs"),
    trigger: (
      <Button
        variant="ghost"
        size="sm"
        aria-label={t("Export logs")}
        className="gap-1.5 text-xs font-normal text-ink-2 data-popup-open:bg-hover pointer-coarse:min-h-11 pointer-coarse:min-w-11"
      >
        {exporting ? (
          <Loader2
            className="size-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : (
          <Download className="size-3.5" aria-hidden="true" />
        )}
        <span className="@max-2xl/toolbar:sr-only">{t("Export")}</span>
      </Button>
    ),
    content: (close) => (
      <div className="flex flex-col p-1">
        {EXPORT_FORMATS.map((format) => (
          <Button
            key={format}
            type="button"
            variant="ghost"
            size="sm"
            className={row}
            disabled={exporting !== null}
            onClick={() => {
              close();
              onExport(format);
            }}
          >
            <FileDown className="size-3.5" aria-hidden="true" />
            {labels[format]}
          </Button>
        ))}
        <span className="my-1 h-px bg-line-soft" aria-hidden="true" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={row}
          onClick={() => {
            close();
            onOpenApi();
          }}
        >
          <Code2 className="size-3.5" aria-hidden="true" />
          {t("Logs API")}
        </Button>
      </div>
    ),
  };
}

export function LogsToolbar(props: LogsToolbarProps) {
  const { t, language } = useI18n();
  const timeZone = usePublishingTimeZone();
  const { filters, onChange, timeWindow } = props;
  const fields = useLogFilterFields(props);
  const exportPanel = useExportPanel(props);
  const zoom: FilterPill[] = timeWindow.zoomed
    ? [
        {
          key: "zoom",
          label: `${formatLogTimestamp(timeWindow.from, language, timeZone)} – ${formatLogTimestamp(timeWindow.to, language, timeZone)}`,
          removeLabel: t("Reset zoom"),
          remove: props.onResetZoom,
        },
      ]
    : [];
  const pills = [
    ...zoom,
    ...buildFilterPills({
      filters,
      brandProfiles: props.brandProfiles,
      channels: props.channels,
      apiKeys: props.apiKeys,
      onChange,
    }),
  ];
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
    <TopToolbar>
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
      <div className="ml-auto flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("Refresh")}
          title={t("Refresh")}
          disabled={props.refreshing}
          onClick={props.onRefresh}
          className="size-(--control-height-sm) text-ink-2 pointer-coarse:size-11"
        >
          <RotateCw
            className={cn(
              "size-3.5",
              props.refreshing && "animate-spin motion-reduce:animate-none",
            )}
            aria-hidden="true"
          />
        </Button>
        <TopToolbarFilters
          columns={2}
          activeCount={activeLogFilterCount(filters)}
          onClearAll={props.onReset}
          fields={fields}
          beside={exportPanel}
        />
      </div>
    </TopToolbar>
  );
}
