import { GitBranch, ScrollText } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Empty, EmptyDescription, EmptyIcon, EmptyTitle } from "@medias/ui/empty";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { StatusPill } from "@medias/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@medias/ui/table";

import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { formatUsername } from "@/lib/format";
import { platformDisplayName } from "@/lib/platforms";
import { brandProfileColorClass, type ActivityLogEntry } from "@/types";
import {
  formatLogDuration,
  formatLogTimestamp,
  logCategoryLabel,
  logEntryStatusPresentation,
  logEntryTitle,
  logStatusPresentationLabel,
} from "./log-filters";

function channelLabel(entry: ActivityLogEntry): string {
  const channel = entry.channel;
  if (!channel) return "—";
  return formatUsername(channel.username) ?? channel.display_name?.trim() ?? channel.id.slice(0, 8);
}

function LogStatusCell({
  entry,
  onFilterStatus,
}: {
  entry: ActivityLogEntry;
  onFilterStatus: (entry: ActivityLogEntry) => void;
}) {
  const { t } = useI18n();
  const status = logEntryStatusPresentation(entry);
  const statusLabel = logStatusPresentationLabel(status, t);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={(event) => {
        event.stopPropagation();
        onFilterStatus(entry);
      }}
      aria-label={t("Filter by status {status}", { status: statusLabel })}
      className="h-auto min-h-0 rounded-chip p-0 font-normal hover:bg-transparent"
    >
      <StatusPill tone={status.tone}>{statusLabel}</StatusPill>
    </Button>
  );
}

function LogActivityCell({
  entry,
  onOpenEntry,
}: {
  entry: ActivityLogEntry;
  onOpenEntry: (entry: ActivityLogEntry) => void;
}) {
  const { t } = useI18n();
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={(event) => {
        event.stopPropagation();
        onOpenEntry(entry);
      }}
      className="flex h-auto w-full min-w-0 flex-col items-start justify-start gap-0 whitespace-normal rounded-xs p-0 text-left font-normal hover:bg-transparent"
    >
      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="break-all font-mono text-xs font-semibold text-ink">
          {logEntryTitle(entry)}
        </span>
        <span className="rounded-chip bg-inset px-1.5 py-0.5 text-[10px] font-medium text-ink-3">
          {logCategoryLabel(entry.category, t)}
        </span>
      </span>
      {(entry.summary ?? entry.error_message) && (
        <span className="mt-0.5 line-clamp-2 block text-xs text-ink-2">
          {entry.summary ?? entry.error_message}
        </span>
      )}
    </Button>
  );
}

function LogBrandChannelCell({
  entry,
  onFilterBrand,
  onFilterChannel,
}: {
  entry: ActivityLogEntry;
  onFilterBrand: (entry: ActivityLogEntry) => void;
  onFilterChannel: (entry: ActivityLogEntry) => void;
}) {
  const { t } = useI18n();
  if (!entry.brand_profile && !entry.channel) {
    return <span className="text-xs text-ink-3">—</span>;
  }
  return (
    <div className="flex min-w-0 flex-col items-start gap-0.5">
      {entry.brand_profile && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={(event) => {
            event.stopPropagation();
            onFilterBrand(entry);
          }}
          aria-label={t("Filter by Brand Profile {name}", { name: entry.brand_profile.name })}
          className="h-auto min-h-0 max-w-full justify-start gap-1.5 rounded-xs px-0 py-0 text-left text-xs font-normal text-ink-2 hover:bg-transparent hover:text-ink"
        >
          <span
            className={`size-2.5 shrink-0 rounded-full ${brandProfileColorClass(entry.brand_profile.color)}`}
            aria-hidden="true"
          />
          <span className="truncate">{entry.brand_profile.name}</span>
        </Button>
      )}
      {entry.channel && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={(event) => {
            event.stopPropagation();
            onFilterChannel(entry);
          }}
          aria-label={t("Filter by channel {name}", { name: channelLabel(entry) })}
          className="h-auto min-h-0 max-w-full justify-start truncate rounded-xs px-0 py-0 text-left text-[11px] font-normal text-ink-3 hover:bg-transparent hover:text-ink"
        >
          {channelLabel(entry)}
        </Button>
      )}
    </div>
  );
}

function LogTraceCell({
  entry,
  onOpenTrace,
}: {
  entry: ActivityLogEntry;
  onOpenTrace: (entry: ActivityLogEntry) => void;
}) {
  const { t } = useI18n();
  if (entry.trace_span_count <= 1) return <span className="text-xs text-ink-3">—</span>;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={(event) => {
        event.stopPropagation();
        onOpenTrace(entry);
      }}
      aria-label={t("Open trace with {count} spans", { count: entry.trace_span_count })}
      className="h-auto min-h-0 gap-1 rounded-chip px-1.5 py-0.5 text-[11px] font-medium text-ink-2 shadow-none"
    >
      <GitBranch className="size-3" aria-hidden="true" />
      {t("{count} steps", { count: entry.trace_span_count })}
    </Button>
  );
}

export function LogsTableRow({
  entry,
  selected,
  timeZone,
  onOpenEntry,
  onOpenTrace,
  onFilterStatus,
  onFilterBrand,
  onFilterChannel,
}: {
  entry: ActivityLogEntry;
  selected: boolean;
  timeZone: string;
  onOpenEntry: (entry: ActivityLogEntry) => void;
  onOpenTrace: (entry: ActivityLogEntry) => void;
  onFilterStatus: (entry: ActivityLogEntry) => void;
  onFilterBrand: (entry: ActivityLogEntry) => void;
  onFilterChannel: (entry: ActivityLogEntry) => void;
}) {
  const { language } = useI18n();
  return (
    <TableRow
      data-log-row=""
      data-log-id={entry.id}
      data-selected={selected ? "true" : undefined}
      aria-selected={selected}
      className="cursor-pointer align-top"
      onClick={() => onOpenEntry(entry)}
    >
      <TableCell className="py-2.5 align-top">
        <time
          dateTime={entry.occurred_at}
          title={entry.occurred_at}
          className="whitespace-nowrap font-mono text-[11px] tabular-nums text-ink-2"
        >
          {formatLogTimestamp(entry.occurred_at, language, timeZone)}
        </time>
      </TableCell>
      <TableCell className="py-2.5 align-top">
        <LogStatusCell entry={entry} onFilterStatus={onFilterStatus} />
      </TableCell>
      <TableCell className="py-2.5 align-top">
        <LogActivityCell entry={entry} onOpenEntry={onOpenEntry} />
      </TableCell>
      <TableCell className="py-2.5 align-top">
        {entry.platform ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
            <PlatformIcon provider={entry.platform} className="size-3.5" />
            {platformDisplayName(entry.platform)}
          </span>
        ) : (
          <span className="text-xs text-ink-3">—</span>
        )}
      </TableCell>
      <TableCell className="py-2.5 align-top">
        <LogBrandChannelCell
          entry={entry}
          onFilterBrand={onFilterBrand}
          onFilterChannel={onFilterChannel}
        />
      </TableCell>
      <TableCell className="py-2.5 align-top">
        <LogTraceCell entry={entry} onOpenTrace={onOpenTrace} />
      </TableCell>
      <TableCell className="py-2.5 text-right align-top">
        <span className="whitespace-nowrap font-mono text-xs tabular-nums text-ink-2">
          {formatLogDuration(entry.duration_ms)}
        </span>
      </TableCell>
    </TableRow>
  );
}

function SkeletonCell({ wide = false }: { wide?: boolean }) {
  return (
    <TableCell>
      <span className={`block h-3.5 rounded-chip bg-muted ${wide ? "w-2/3" : "w-24"}`} />
    </TableCell>
  );
}

export function LogsTableSkeleton() {
  const { t } = useI18n();
  return (
    <div className="overflow-x-auto" data-lenis-prevent>
      <MeasuredSkeleton
        label={t("Loading logs…")}
        sample={
          <div className="min-w-[900px]">
            <Table aria-label={t("Activity logs")}>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">{t("Time")}</TableHead>
                  <TableHead className="w-20">{t("Status")}</TableHead>
                  <TableHead>{t("Activity")}</TableHead>
                  <TableHead className="w-28">{t("Platform")}</TableHead>
                  <TableHead className="w-44">{t("Brand & Channel")}</TableHead>
                  <TableHead className="w-24">{t("Trace")}</TableHead>
                  <TableHead className="w-24 text-right">{t("Duration")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Array.from({ length: 5 }, (_, index) => (
                  <TableRow key={index}>
                    <SkeletonCell />
                    <SkeletonCell />
                    <SkeletonCell wide />
                    <SkeletonCell />
                    <SkeletonCell />
                    <SkeletonCell />
                    <SkeletonCell />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        }
      />
    </div>
  );
}

export function LogsEmptyState({ onResetFilters }: { onResetFilters: () => void }) {
  const { t } = useI18n();
  return (
    <Empty>
      <EmptyIcon>
        <ScrollText className="size-5" aria-hidden="true" />
      </EmptyIcon>
      <EmptyTitle>{t("No logs match these filters")}</EmptyTitle>
      <EmptyDescription>{t("Try widening the time range or removing a filter.")}</EmptyDescription>
      <Button type="button" variant="outline" size="sm" onClick={onResetFilters}>
        {t("Reset filters")}
      </Button>
    </Empty>
  );
}

export function LogsTableFooter({
  count,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  count: number;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-4 text-xs text-ink-3 sm:px-6">
      {hasMore && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? t("Loading…") : t("Load more")}
        </Button>
      )}
      <span>
        {hasMore ? t("Showing {count} logs", { count }) : t("All {count} logs loaded", { count })}
      </span>
    </div>
  );
}
