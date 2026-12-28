import { useState } from "react";
import { Check, Code2, Copy, ListFilter } from "lucide-react";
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

function LogErrorCallout({ entry }: { entry: ActivityLogEntry }) {
  const { t } = useI18n();
  if (entry.status !== "failed" && entry.error_code === null) return null;
  return (
    <Alert variant="destructive" className="block space-y-1">
      {entry.error_code && <code className="block font-mono text-xs">{entry.error_code}</code>}
      {entry.error_message && <p className="break-words text-sm">{entry.error_message}</p>}
      <p className="text-xs">{entry.retryable ? t("Retryable: Yes") : t("Retryable: No")}</p>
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
  const actions = [
    curlCommand
      ? {
          id: "curl",
          label: t("Copy as cURL"),
          icon: copied === "curl" ? Check : Code2,
          done: copied === "curl",
          onPress: () => copy("curl", curlCommand),
        }
      : null,
    {
      id: "json",
      label: t("Copy all details"),
      icon: copied === "json" ? Check : Copy,
      done: copied === "json",
      onPress: () => copy("json", logEntryCopyJson(entry)),
    },
    {
      id: "trace",
      label: t("Filter by Trace ID"),
      icon: ListFilter,
      done: false,
      onPress: () => onFilterTrace(entry.trace_id),
    },
  ].filter((action) => action !== null);
  return actions.map(({ id, label, icon: Icon, done, onPress }) => (
    <Button
      key={id}
      type="button"
      variant="ghost"
      size="icon"
      className="size-8 pointer-coarse:size-11"
      aria-label={label}
      title={label}
      onClick={onPress}
    >
      <Icon className="size-4" aria-hidden="true" />
      {done && <span className="sr-only">{t("Copied")}</span>}
    </Button>
  ));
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
  const overview = <LogDrawerOverview entry={entry} timeZone={timeZone} onNavigate={onClose} />;
  const withError = (
    <div className="space-y-4">
      <LogErrorCallout entry={entry} />
      {overview}
    </div>
  );
  if (entry.trace_span_count <= 1) return withError;
  return (
    <Tabs
      value={tab}
      onValueChange={(next) => {
        if (next === "overview" || next === "trace") onTabChange(next);
      }}
    >
      <TabsList variant="line" aria-label={t("Log detail sections")} className="w-full">
        <TabsTrigger value="overview">{t("Overview")}</TabsTrigger>
        <TabsTrigger value="trace">
          {t("Trace")} ({entry.trace_span_count})
        </TabsTrigger>
      </TabsList>
      <TabsContent value="overview" className="mt-4">
        {withError}
      </TabsContent>
      <TabsContent value="trace" className="mt-4">
        <LogDrawerTraceTab entry={entry} active={tab === "trace"} />
      </TabsContent>
    </Tabs>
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
      title={<span className="break-all font-mono text-sm">{title}</span>}
      subtitle={
        <StatusPill tone={status.tone} variant="plain" className="mt-1">
          {logStatusPresentationLabel(status, t)}
        </StatusPill>
      }
      description={description}
      className="sm:max-w-160"
      actions={<DrawerActions key={entry.id} entry={entry} onFilterTrace={onFilterTrace} />}
    >
      <DrawerBody entry={entry} tab={tab} onTabChange={onTabChange} onClose={onClose} />
    </SideDialog>
  );
}
