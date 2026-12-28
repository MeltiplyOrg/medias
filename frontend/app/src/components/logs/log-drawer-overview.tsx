import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Schema } from "effect";
import { cn } from "@medias/ui/utils";

import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { formatUsername } from "@/lib/format";
import { brandProfileColorClass, type ActivityLogEntry } from "@/types";
import { CopyButton } from "./log-copy-button";
import {
  formatLogDuration,
  formatLogTimestamp,
  logCategoryLabel,
  logServiceLabel,
  logSourceLabel,
  shortId,
} from "./log-filters";

function MetaItem({
  label,
  children,
  className,
  valueClassName,
  title,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  valueClassName?: string;
  title?: string;
}) {
  return (
    <div className={className}>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-3">{label}</dt>
      <dd className={cn("text-xs text-ink", valueClassName)} title={title}>
        {children}
      </dd>
    </div>
  );
}

function PrimaryMetadata({
  entry,
  language,
  timeZone,
  occurredLabel,
}: {
  entry: ActivityLogEntry;
  language: string;
  timeZone: string;
  occurredLabel: string;
}) {
  const { t } = useI18n();
  return (
    <>
      <MetaItem label={t("Time")} title={entry.occurred_at}>
        {occurredLabel}
        <span className="block font-mono text-[11px] text-ink-3">
          {formatLogTimestamp(entry.occurred_at, language, timeZone)} {timeZone}
        </span>
      </MetaItem>
      <MetaItem label={t("Duration")} valueClassName="font-mono tabular-nums">
        {formatLogDuration(entry.duration_ms)}
      </MetaItem>
      <MetaItem label={t("Category")}>{logCategoryLabel(entry.category, t)}</MetaItem>
      <MetaItem label={t("Source")}>{logSourceLabel(entry.source, t)}</MetaItem>
      <MetaItem label={t("Service")} valueClassName="font-mono">
        {logServiceLabel(entry.service, t)}
      </MetaItem>
      <MetaItem label={t("Status code")} valueClassName="font-mono">
        {entry.http_status ?? "—"}
      </MetaItem>
      <MetaItem label={t("Route / Action")} className="sm:col-span-2" valueClassName="space-y-0.5">
        <div className="break-all font-mono">{entry.route ?? entry.action}</div>
        {entry.route && entry.action && (
          <div className="break-all font-mono text-[11px] text-ink-3">{entry.action}</div>
        )}
      </MetaItem>
    </>
  );
}

function ContextMetadata({ entry }: { entry: ActivityLogEntry }) {
  const { t } = useI18n();
  return (
    <>
      <MetaItem label={t("Request ID")} valueClassName="flex items-center gap-1">
        <span className="min-w-0 break-all font-mono">{entry.request_id ?? "—"}</span>
        {entry.request_id && <CopyButton value={entry.request_id} label={t("Request ID")} />}
      </MetaItem>
      <MetaItem label={t("Trace ID")} valueClassName="flex items-center gap-1">
        <span className="min-w-0 break-all font-mono">{entry.trace_id}</span>
        <CopyButton value={entry.trace_id} label={t("Trace ID")} />
      </MetaItem>
      <MetaItem label={t("Brand Profile")} valueClassName="flex items-center gap-1.5">
        {entry.brand_profile ? (
          <>
            <span
              className={cn(
                "size-2.5 shrink-0 rounded-full",
                brandProfileColorClass(entry.brand_profile.color),
              )}
              aria-hidden="true"
            />
            <span className="truncate">{entry.brand_profile.name}</span>
          </>
        ) : (
          <span className="text-ink-3">—</span>
        )}
      </MetaItem>
      <MetaItem label={t("Channel")} valueClassName="flex min-w-0 items-center gap-1.5">
        {entry.channel ? (
          <>
            <PlatformIcon provider={entry.channel.platform} className="size-3.5" />
            <span className="truncate">
              {formatUsername(entry.channel.username) ??
                entry.channel.display_name ??
                entry.channel.id.slice(0, 8)}
            </span>
          </>
        ) : (
          <span className="text-ink-3">—</span>
        )}
      </MetaItem>
      <MetaItem label={t("API Key")}>{entry.api_key?.name ?? "—"}</MetaItem>
      <MetaItem label={t("Actor")} valueClassName="min-w-0">
        {entry.actor ? (
          <>
            <span className="block truncate">{entry.actor.display_name ?? entry.actor.email}</span>
            {entry.actor.display_name && (
              <span className="block truncate text-[11px] text-ink-3">{entry.actor.email}</span>
            )}
          </>
        ) : (
          <span className="text-ink-3">—</span>
        )}
      </MetaItem>
    </>
  );
}

function DetailLink({
  href,
  children,
  onNavigate,
}: {
  href: string;
  children: ReactNode;
  onNavigate: () => void;
}) {
  const navigate = useNavigate();
  return (
    <a
      href={href}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        onNavigate();
        void navigate({ href });
      }}
      className="break-all font-medium text-accent-ink underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </a>
  );
}

function LogLinkedRecords({
  entry,
  onNavigate,
}: {
  entry: ActivityLogEntry;
  onNavigate: () => void;
}) {
  const { t } = useI18n();
  if (!entry.post_id && !entry.distribution_id && !entry.asset_id) return null;
  const postPrefix = entry.post_id ? `editPostId=${entry.post_id}&` : "";
  return (
    <section aria-label={t("Linked records")} className="mt-4 space-y-1.5">
      <h3 className="text-xs font-semibold text-ink">{t("Linked records")}</h3>
      <ul className="space-y-1 text-xs">
        {entry.post_id && (
          <li className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-ink-3">{t("Post")}</span>
            <DetailLink href={`/posts?editPostId=${entry.post_id}`} onNavigate={onNavigate}>
              {shortId(entry.post_id, 12)}
            </DetailLink>
          </li>
        )}
        {entry.distribution_id && (
          <li className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-ink-3">{t("Distribution")}</span>
            <DetailLink
              href={`/posts?${postPrefix}distributionId=${entry.distribution_id}`}
              onNavigate={onNavigate}
            >
              {shortId(entry.distribution_id, 12)}
            </DetailLink>
          </li>
        )}
        {entry.asset_id && (
          <li className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-ink-3">{t("Asset")}</span>
            <DetailLink
              href={`/posts?${postPrefix || "view=composer&"}assetId=${entry.asset_id}`}
              onNavigate={onNavigate}
            >
              {shortId(entry.asset_id, 12)}
            </DetailLink>
          </li>
        )}
      </ul>
    </section>
  );
}

function DetailValue({ value }: { value: ActivityLogEntry["details"][string] }) {
  if (value === null || value === undefined) return <span className="text-ink-3">—</span>;
  if (Schema.is(Schema.String)(value)) {
    return <span className="break-words">{value || "—"}</span>;
  }
  if (Schema.is(Schema.Number)(value) || Schema.is(Schema.Boolean)(value)) {
    return <span className="font-mono">{String(value)}</span>;
  }
  return (
    <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all rounded-control bg-inset p-2 font-mono text-[11px] leading-relaxed text-ink-2">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function LogDetailsList({ entry }: { entry: ActivityLogEntry }) {
  const { t } = useI18n();
  const entries = Object.entries(entry.details);
  return (
    <section aria-label={t("Details")} className="mt-5">
      <h3 className="mb-1.5 text-xs font-semibold text-ink">{t("Details")}</h3>
      {entries.length === 0 ? (
        <p className="text-xs text-ink-3">{t("No additional details.")}</p>
      ) : (
        <dl className="divide-y divide-line-soft rounded-card border border-line">
          {entries.map(([key, value]) => (
            <div
              key={key}
              className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-2 px-2.5 py-2 text-xs"
            >
              <dt className="break-all font-mono text-[11px] text-ink-3">{key}</dt>
              <dd className="min-w-0 text-ink-2">
                <DetailValue value={value} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function LogDrawerOverview({
  entry,
  timeZone,
  onNavigate,
}: {
  entry: ActivityLogEntry;
  timeZone: string;
  onNavigate: () => void;
}) {
  const { language } = useI18n();
  const occurredLabel = new Date(entry.occurred_at).toLocaleString(language, {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone,
  });
  return (
    <>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        <PrimaryMetadata
          entry={entry}
          language={language}
          timeZone={timeZone}
          occurredLabel={occurredLabel}
        />
        <ContextMetadata entry={entry} />
      </dl>
      <LogLinkedRecords entry={entry} onNavigate={onNavigate} />
      <LogDetailsList entry={entry} />
    </>
  );
}
