import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Schema } from "effect";
import { Field, FieldList } from "@medias/ui/section-card";
import { cn } from "@medias/ui/utils";

import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { formatUsername } from "@/lib/format";
import { brandProfileColorClass, type ActivityLogEntry } from "@/types";
import { CopyButton } from "./log-copy-button";
import {
  formatLogDuration,
  logCategoryLabel,
  logServiceLabel,
  logSourceLabel,
  shortId,
} from "./log-filters";

function Copyable({ value, label }: { value: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="min-w-0 break-all font-mono text-xs">{value}</span>
      <CopyButton value={value} label={label} />
    </span>
  );
}

function EventFields({ entry, occurredLabel }: { entry: ActivityLogEntry; occurredLabel: string }) {
  const { t } = useI18n();
  return (
    <>
      <Field label={t("Time")}>
        <time dateTime={entry.occurred_at} title={entry.occurred_at}>
          {occurredLabel}
        </time>
      </Field>
      <Field label={t("Duration")}>
        <span className="font-mono tabular-nums">{formatLogDuration(entry.duration_ms)}</span>
      </Field>
      <Field label={t("Category")}>{logCategoryLabel(entry.category, t)}</Field>
      <Field label={t("Source")}>
        {logSourceLabel(entry.source, t)} · {logServiceLabel(entry.service, t)}
      </Field>
      {entry.route && entry.action && (
        <Field label={t("Action")}>
          <span className="break-all font-mono text-xs">{entry.action}</span>
        </Field>
      )}
    </>
  );
}

function ContextFields({ entry }: { entry: ActivityLogEntry }) {
  const { t } = useI18n();
  return (
    <>
      {entry.brand_profile && (
        <Field label={t("Brand Profile")}>
          <span className="flex items-center gap-1.5">
            <span
              className={cn(
                "size-2 shrink-0 rounded-full",
                brandProfileColorClass(entry.brand_profile.color),
              )}
              aria-hidden="true"
            />
            <span className="truncate">{entry.brand_profile.name}</span>
          </span>
        </Field>
      )}
      {entry.channel && (
        <Field label={t("Channel")}>
          <span className="flex min-w-0 items-center gap-1.5">
            <PlatformIcon provider={entry.channel.platform} className="size-3.5" />
            <span className="truncate">
              {formatUsername(entry.channel.username) ??
                entry.channel.display_name ??
                entry.channel.id.slice(0, 8)}
            </span>
          </span>
        </Field>
      )}
      {entry.api_key && <Field label={t("API Key")}>{entry.api_key.name}</Field>}
      {entry.actor && (
        <Field label={t("Actor")}>
          <span className="block truncate">{entry.actor.display_name ?? entry.actor.email}</span>
          {entry.actor.display_name && (
            <span className="block truncate text-xs text-ink-3">{entry.actor.email}</span>
          )}
        </Field>
      )}
      {entry.request_id && (
        <Field label={t("Request ID")}>
          <Copyable value={entry.request_id} label={t("Request ID")} />
        </Field>
      )}
      <Field label={t("Trace ID")}>
        <Copyable value={entry.trace_id} label={t("Trace ID")} />
      </Field>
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

function LinkedFields({ entry, onNavigate }: { entry: ActivityLogEntry; onNavigate: () => void }) {
  const { t } = useI18n();
  const postPrefix = entry.post_id ? `editPostId=${entry.post_id}&` : "";
  const records = [
    { label: t("Post"), id: entry.post_id, href: `/posts?editPostId=${entry.post_id}` },
    {
      label: t("Distribution"),
      id: entry.distribution_id,
      href: `/posts?${postPrefix}distributionId=${entry.distribution_id}`,
    },
    {
      label: t("Asset"),
      id: entry.asset_id,
      href: `/posts?${postPrefix || "view=composer&"}assetId=${entry.asset_id}`,
    },
  ];
  return records.map(
    ({ label, id, href }) =>
      id && (
        <Field key={label} label={label}>
          <DetailLink href={href} onNavigate={onNavigate}>
            {shortId(id, 12)}
          </DetailLink>
        </Field>
      ),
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
    <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all rounded-control bg-inset p-2 font-mono text-xs leading-relaxed text-ink-2">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function LogDetailsList({ entry }: { entry: ActivityLogEntry }) {
  const { t } = useI18n();
  const entries = Object.entries(entry.details);
  if (entries.length === 0) return null;
  return (
    <section aria-label={t("Details")} className="border-t border-line pt-4">
      <h3 className="mb-3 text-(length:--font-size-ui) font-semibold text-ink">{t("Details")}</h3>
      <FieldList>
        {entries.map(([key, value]) => (
          <Field key={key} label={<span className="break-all font-mono text-xs">{key}</span>}>
            <DetailValue value={value} />
          </Field>
        ))}
      </FieldList>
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
    <div className="space-y-4">
      <FieldList>
        <EventFields entry={entry} occurredLabel={occurredLabel} />
        <ContextFields entry={entry} />
        <LinkedFields entry={entry} onNavigate={onNavigate} />
      </FieldList>
      <LogDetailsList entry={entry} />
    </div>
  );
}
