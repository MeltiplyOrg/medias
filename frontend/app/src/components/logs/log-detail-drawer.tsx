import { useState } from "react";
import {
  Bell,
  ChartColumn,
  Code2,
  Copy,
  GitBranch,
  Image as ImageIcon,
  Inbox,
  ListOrdered,
  Send,
  Share2,
  Shield,
  TriangleAlert,
} from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { SideDialog } from "@medias/ui/side-dialog";
import { StatusPill } from "@medias/ui/status-pill";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@medias/ui/tabs";

import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { getApiBaseUrl } from "@/lib/env";
import { useI18n } from "@/lib/i18n";
import { platformDisplayName } from "@/lib/platforms";
import type { ActivityLogEntry } from "@/types";
import { copyLogValueToClipboard } from "./log-copy-button";
import { LogDrawerOverview } from "./log-drawer-overview";
import { LogDrawerTraceTab } from "./log-drawer-trace-tab";
import {
  buildEntryCurlCommand,
  logEntryCopyJson,
  logEntryStatusPresentation,
  logEntryTitle,
  logStatusPresentationLabel,
} from "./log-filters";

export type LogDrawerTab = "overview" | "trace";

function categoryIconElement(category: ActivityLogEntry["category"]) {
  const className = "size-4 shrink-0 text-ink-2";
  switch (category) {
    case "api_request":
      return <Code2 className={className} aria-hidden="true" />;
    case "publishing":
      return <Send className={className} aria-hidden="true" />;
    case "media":
      return <ImageIcon className={className} aria-hidden="true" />;
    case "channel":
      return <Share2 className={className} aria-hidden="true" />;
    case "inbox":
      return <Inbox className={className} aria-hidden="true" />;
    case "analytics":
      return <ChartColumn className={className} aria-hidden="true" />;
    case "queue":
      return <ListOrdered className={className} aria-hidden="true" />;
    case "notification":
      return <Bell className={className} aria-hidden="true" />;
    case "audit":
      return <Shield className={className} aria-hidden="true" />;
  }
}

function LogErrorCallout({ entry }: { entry: ActivityLogEntry }) {
  const { t } = useI18n();
  if (entry.status !== "failed" && entry.error_code === null) return null;
  return (
    <Alert variant="destructive" className="mt-3 block">
      <div className="flex items-start gap-2">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{t("Error")}</span>
            {entry.error_code && (
              <code className="rounded-chip bg-red/10 px-1.5 py-0.5 font-mono text-[11px]">
                {entry.error_code}
              </code>
            )}
          </div>
          {entry.error_message && (
            <p className="break-words text-xs leading-relaxed">{entry.error_message}</p>
          )}
          <p className="text-xs">{entry.retryable ? t("Retryable: Yes") : t("Retryable: No")}</p>
        </div>
      </div>
    </Alert>
  );
}

function DrawerActions({
  entry,
  onFilterTrace,
}: {
  entry: ActivityLogEntry;
  onFilterTrace: (traceId: string) => void;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<"curl" | "json" | null>(null);
  const curlCommand = buildEntryCurlCommand(entry, getApiBaseUrl());
  const copy = (kind: "curl" | "json", value: string) => {
    setCopied(kind);
    copyLogValueToClipboard(value, t);
  };
  return (
    <>
      {curlCommand && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={t("Copy as cURL")}
          title={t("Copy as cURL")}
          onClick={() => copy("curl", curlCommand)}
        >
          <Code2 className="size-3.5" aria-hidden="true" />
          <span className="hidden md:inline">{copied === "curl" ? t("Copied") : t("cURL")}</span>
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={t("Copy all details")}
        title={t("Copy all details")}
        onClick={() => copy("json", logEntryCopyJson(entry))}
      >
        <Copy className="size-3.5" aria-hidden="true" />
        <span className="hidden md:inline">{copied === "json" ? t("Copied") : t("Details")}</span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={t("Filter by Trace ID")}
        title={t("Filter by Trace ID")}
        onClick={() => onFilterTrace(entry.trace_id)}
      >
        <GitBranch className="size-3.5" aria-hidden="true" />
        <span className="hidden md:inline">{t("Trace")}</span>
      </Button>
    </>
  );
}

function drawerSubtitle(entry: ActivityLogEntry): string {
  return [
    entry.platform ? platformDisplayName(entry.platform) : null,
    entry.brand_profile?.name ?? null,
    entry.channel
      ? (entry.channel.username ?? entry.channel.display_name ?? entry.channel.id.slice(0, 8))
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface LogDetailDrawerProps {
  entry: ActivityLogEntry | null;
  tab: LogDrawerTab;
  onTabChange: (tab: LogDrawerTab) => void;
  onClose: () => void;
  onFilterTrace: (traceId: string) => void;
}

function DrawerBody({
  entry,
  tab,
  onTabChange,
  onClose,
}: {
  entry: ActivityLogEntry;
  tab: LogDrawerTab;
  onTabChange: (tab: LogDrawerTab) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const timeZone = usePublishingTimeZone();
  const status = logEntryStatusPresentation(entry);
  const subtitle = drawerSubtitle(entry);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill tone={status.tone}>{logStatusPresentationLabel(status, t)}</StatusPill>
        {subtitle && <span className="text-xs text-ink-2">{subtitle}</span>}
      </div>
      <LogErrorCallout entry={entry} />
      <Tabs
        value={tab}
        onValueChange={(next) => {
          if (next === "overview" || next === "trace") onTabChange(next);
        }}
        className="mt-4"
      >
        <TabsList variant="line" aria-label={t("Log detail sections")} className="w-full">
          <TabsTrigger value="overview">{t("Overview")}</TabsTrigger>
          <TabsTrigger value="trace">
            {t("Trace")}
            {entry.trace_span_count > 1 ? ` (${entry.trace_span_count})` : ""}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-3">
          <LogDrawerOverview entry={entry} timeZone={timeZone} onNavigate={onClose} />
        </TabsContent>
        <TabsContent value="trace" className="mt-3">
          <LogDrawerTraceTab entry={entry} active={tab === "trace"} />
        </TabsContent>
      </Tabs>
    </>
  );
}

export function LogDetailDrawer({
  entry,
  tab,
  onTabChange,
  onClose,
  onFilterTrace,
}: LogDetailDrawerProps) {
  const { t } = useI18n();
  if (!entry) return null;
  const status = logEntryStatusPresentation(entry);
  const title = logEntryTitle(entry);
  const description = `${logStatusPresentationLabel(status, t)}${drawerSubtitle(entry) ? ` · ${drawerSubtitle(entry)}` : ""}`;
  return (
    <SideDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      closeLabel={t("Close")}
      title={
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {categoryIconElement(entry.category)}
          <span className="truncate">{title}</span>
        </span>
      }
      description={description}
      className="sm:max-w-160"
      actions={<DrawerActions key={entry.id} entry={entry} onFilterTrace={onFilterTrace} />}
    >
      <DrawerBody entry={entry} tab={tab} onTabChange={onTabChange} onClose={onClose} />
    </SideDialog>
  );
}
