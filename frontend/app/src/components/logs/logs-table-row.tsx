import type { MouseEvent, ReactNode } from "react";
import { GitBranch } from "lucide-react";
import { Button } from "@medias/ui/button";
import { StatusPill } from "@medias/ui/status-pill";
import { TableCell, TableRow } from "@medias/ui/table";
import { cn } from "@medias/ui/utils";

import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { formatUsername } from "@/lib/format";
import { brandProfileColorClass, type ActivityLogEntry } from "@/types";
import {
  formatLogDuration,
  formatLogTimestamp,
  logEntryStatusPresentation,
  logEntryTitle,
  logStatusPresentationLabel,
} from "./log-filters";

export type LogTableLayout = "full" | "compact" | "stacked";

export interface LogRowActions {
  onOpenEntry: (entry: ActivityLogEntry) => void;
  onOpenTrace: (entry: ActivityLogEntry) => void;
  onFilterStatus: (entry: ActivityLogEntry) => void;
  onFilterBrand: (entry: ActivityLogEntry) => void;
  onFilterChannel: (entry: ActivityLogEntry) => void;
}

function channelLabel(entry: ActivityLogEntry): string {
  const channel = entry.channel;
  if (!channel) return "—";
  return formatUsername(channel.username) ?? channel.display_name?.trim() ?? channel.id.slice(0, 8);
}

function RowButton({
  label,
  onPress,
  className,
  children,
}: {
  label: string;
  onPress: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="bare"
      size="sm"
      aria-label={label}
      onClick={(event: MouseEvent) => {
        event.stopPropagation();
        onPress();
      }}
      className={cn(
        "h-auto min-h-5 max-w-full justify-start gap-1.5 rounded-xs px-0 text-xs font-normal pointer-coarse:min-h-11",
        className,
      )}
    >
      {children}
    </Button>
  );
}

function LogStatus({ entry, onPress }: { entry: ActivityLogEntry; onPress?: () => void }) {
  const { t } = useI18n();
  const status = logEntryStatusPresentation(entry);
  const label = logStatusPresentationLabel(status, t);
  const pill = (
    <StatusPill tone={status.tone} variant="plain">
      {label}
    </StatusPill>
  );
  if (!onPress) return pill;
  return (
    <RowButton label={t("Filter by status {status}", { status: label })} onPress={onPress}>
      {pill}
    </RowButton>
  );
}

function TraceCount({ count, onPress }: { count: number; onPress?: () => void }) {
  const { t } = useI18n();
  const content = (
    <>
      <GitBranch className="size-3" aria-hidden="true" />
      <span className="tabular-nums">{count}</span>
    </>
  );
  if (!onPress) {
    return <span className="flex shrink-0 items-center gap-0.5 text-xs text-ink-3">{content}</span>;
  }
  return (
    <RowButton
      label={t("Open trace with {count} spans", { count })}
      onPress={onPress}
      className="shrink-0 gap-0.5 text-ink-3 hover:text-ink"
    >
      {content}
    </RowButton>
  );
}

function LogActivity({
  entry,
  onOpenEntry,
  onOpenTrace,
}: {
  entry: ActivityLogEntry;
  onOpenEntry: (entry: ActivityLogEntry) => void;
  onOpenTrace?: (entry: ActivityLogEntry) => void;
}) {
  const summary = entry.summary ?? entry.error_message;
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          type="button"
          variant="bare"
          size="sm"
          onClick={(event) => {
            event.stopPropagation();
            onOpenEntry(entry);
          }}
          className="h-5 min-h-0 min-w-0 justify-start rounded-xs px-0 font-mono text-xs font-medium text-ink pointer-coarse:min-h-0"
        >
          <span className="truncate">{logEntryTitle(entry)}</span>
        </Button>
        {entry.trace_span_count > 1 && (
          <TraceCount
            count={entry.trace_span_count}
            onPress={onOpenTrace && (() => onOpenTrace(entry))}
          />
        )}
      </div>
      {summary && <p className="truncate text-xs text-ink-3">{summary}</p>}
    </div>
  );
}

function LogSourceCell({
  entry,
  onFilterBrand,
  onFilterChannel,
}: {
  entry: ActivityLogEntry;
  onFilterBrand: (entry: ActivityLogEntry) => void;
  onFilterChannel: (entry: ActivityLogEntry) => void;
}) {
  const { t } = useI18n();
  const platform = entry.platform && (
    <PlatformIcon provider={entry.platform} className="size-3.5 shrink-0" />
  );
  const brand = entry.brand_profile;
  if (!brand && !entry.channel) {
    return platform || <span className="text-xs text-ink-3">—</span>;
  }
  return (
    <RowButton
      label={
        entry.channel
          ? t("Filter by channel {name}", { name: channelLabel(entry) })
          : t("Filter by Brand Profile {name}", { name: brand?.name ?? "" })
      }
      onPress={() => (entry.channel ? onFilterChannel(entry) : onFilterBrand(entry))}
      className="w-full flex-col items-start gap-0.5 hover:text-ink"
    >
      {entry.channel && (
        <span className="flex max-w-full items-center gap-1.5 text-ink-2">
          {platform}
          <span className="truncate">{channelLabel(entry)}</span>
        </span>
      )}
      {brand && (
        <span className="flex max-w-full items-center gap-1.5 text-ink-3">
          <span
            className={cn(
              "mx-0.75 size-2 shrink-0 rounded-full",
              brandProfileColorClass(brand.color),
            )}
            aria-hidden="true"
          />
          <span className="truncate">{brand.name}</span>
        </span>
      )}
    </RowButton>
  );
}

export function LogsTableRow({
  entry,
  layout,
  selected,
  timeZone,
  onOpenEntry,
  onOpenTrace,
  onFilterStatus,
  onFilterBrand,
  onFilterChannel,
}: LogRowActions & {
  entry: ActivityLogEntry;
  layout: LogTableLayout;
  selected: boolean;
  timeZone: string;
}) {
  const { language } = useI18n();
  const time = (
    <time
      dateTime={entry.occurred_at}
      title={entry.occurred_at}
      className="whitespace-nowrap font-mono text-xs tabular-nums text-ink-3"
    >
      {formatLogTimestamp(entry.occurred_at, language, timeZone)}
    </time>
  );
  return (
    <TableRow
      data-log-row=""
      data-log-id={entry.id}
      data-selected={selected ? "true" : undefined}
      aria-selected={selected}
      className="cursor-pointer"
      onClick={() => onOpenEntry(entry)}
    >
      {layout === "stacked" ? (
        <TableCell className="py-2">
          <LogActivity entry={entry} onOpenEntry={onOpenEntry} />
          <div className="mt-1 flex items-center gap-3">
            <LogStatus entry={entry} />
            {time}
          </div>
        </TableCell>
      ) : (
        <>
          <TableCell className="py-2">{time}</TableCell>
          <TableCell className="py-2">
            <LogStatus entry={entry} onPress={() => onFilterStatus(entry)} />
          </TableCell>
          <TableCell className="py-2">
            <LogActivity entry={entry} onOpenEntry={onOpenEntry} onOpenTrace={onOpenTrace} />
          </TableCell>
        </>
      )}
      {layout === "full" && (
        <TableCell className="py-2">
          <LogSourceCell
            entry={entry}
            onFilterBrand={onFilterBrand}
            onFilterChannel={onFilterChannel}
          />
        </TableCell>
      )}
      <TableCell className="py-2 pr-4 text-right font-mono text-xs tabular-nums sm:pr-6">
        {formatLogDuration(entry.duration_ms)}
      </TableCell>
    </TableRow>
  );
}
