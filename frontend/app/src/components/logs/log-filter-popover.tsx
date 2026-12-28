import { useState } from "react";
import { ListFilter } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@medias/ui/popover";

import { useI18n } from "@/lib/i18n";
import type { BrandProfile, PlatformAccount } from "@/types";
import { activeLogFilterCount, hasAnyLogFilter, type LogFilters } from "./log-filters";
import { LogFilterSections } from "./log-filter-sections";

export interface LogFilterPopoverProps {
  filters: LogFilters;
  canReadAudit: boolean;
  brandProfiles: readonly BrandProfile[];
  channels: readonly PlatformAccount[];
  apiKeys: readonly { id: string; name: string }[];
  apiKeysLoading: boolean;
  onChange: (next: LogFilters) => void;
  onReset: () => void;
}

export function LogFilterPopover({
  filters,
  canReadAudit,
  brandProfiles,
  channels,
  apiKeys,
  apiKeysLoading,
  onChange,
  onReset,
}: LogFilterPopoverProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const activeCount = activeLogFilterCount(filters);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          aria-label={activeCount > 0 ? t("Filter ({count})", { count: activeCount }) : t("Filter")}
        >
          <ListFilter className="size-3.5" aria-hidden="true" />
          <span>{t("Filter")}</span>
          {activeCount > 0 && (
            <span className="rounded-chip bg-accent-tint px-1 text-[10px] font-semibold text-accent-ink">
              {activeCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(440px,calc(100vw-2rem))] p-0"
        aria-label={t("Log filters")}
      >
        <div className="flex max-h-[min(660px,78dvh)] flex-col">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2.5">
            <h2 className="text-sm font-semibold text-ink">{t("Filters")}</h2>
            {activeCount > 0 && (
              <span className="rounded-chip bg-accent-tint px-1.5 py-0.5 text-[10px] font-semibold text-accent-ink">
                {t("{count} active", { count: activeCount })}
              </span>
            )}
          </div>
          <div
            data-lenis-prevent
            className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3"
          >
            <LogFilterSections
              filters={filters}
              canReadAudit={canReadAudit}
              brandProfiles={brandProfiles}
              channels={channels}
              apiKeys={apiKeys}
              apiKeysLoading={apiKeysLoading}
              onChange={onChange}
            />
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-3 py-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onReset}
              disabled={!hasAnyLogFilter(filters)}
            >
              {t("Reset filters")}
            </Button>
            <Button type="button" size="sm" onClick={() => setOpen(false)}>
              {t("Done")}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
