import { Field, FieldList, SectionCard, SettingList, SettingRow } from "@medias/ui/section-card";
import { StatusPill } from "@medias/ui/status-pill";

import { useI18n } from "@/lib/i18n";
import type { OperatorWorkspaceDetail } from "@/lib/operator-api";

import { formatStorage } from "@/lib/format-storage";

export function UsageSection({ workspace }: { workspace: OperatorWorkspaceDetail }) {
  const { t } = useI18n();
  const { entitlements, usage } = workspace;
  return (
    <SectionCard aria-label={t("Details")} title={t("Details")}>
      <FieldList>
        <Field label={t("Plan tier")}>{entitlements.plan_tier}</Field>
        <Field label={t("Status")}>{entitlements.status}</Field>
        <Field label={t("Publishing frozen")}>
          {entitlements.publishing_frozen ? t("Yes") : t("No")}
        </Field>
        <Field label={t("Connected accounts")}>
          {usage.connected_accounts} / {entitlements.limits.connected_accounts}
        </Field>
        <Field label={t("Daily publishes today")}>
          {usage.daily_publishes_today} / {entitlements.limits.daily_publishes}
        </Field>
        <Field label={t("Storage used")}>
          {formatStorage(usage.storage_bytes)} / {formatStorage(entitlements.limits.storage_bytes)}
        </Field>
        <Field label={t("Overrides")}>
          {entitlements.overrides.connected_accounts ?? t("None")},{" "}
          {entitlements.overrides.daily_publishes ?? t("None")},{" "}
          {entitlements.overrides.storage_bytes ?? t("None")}
        </Field>
      </FieldList>
    </SectionCard>
  );
}

export function ListsSection({ workspace }: { workspace: OperatorWorkspaceDetail }) {
  const { t } = useI18n();
  return (
    <>
      <SectionCard aria-label={t("Members")} title={t("Members")}>
        <SettingList>
          {workspace.members.map((member) => (
            <SettingRow
              key={member.user_id}
              label={member.display_name ?? member.email}
              description={`${member.email} · ${member.role}`}
              control={<StatusPill tone="neutral">{member.status}</StatusPill>}
            />
          ))}
        </SettingList>
      </SectionCard>
      <SectionCard aria-label={t("Channels")} title={t("Channels")}>
        <SettingList>
          {workspace.connected_channels.map((channel) => (
            <SettingRow
              key={channel.platform_user_id}
              label={channel.handle ?? channel.platform_user_id}
              description={channel.platform}
              control={<StatusPill tone="neutral">{channel.connection_status}</StatusPill>}
            />
          ))}
        </SettingList>
      </SectionCard>
      <SectionCard aria-label={t("Failed publishes")} title={t("Failed publishes")}>
        {workspace.recent_failed_distributions.length === 0 ? (
          <p className="text-sm text-ink-3">{t("No failed publishes.")}</p>
        ) : (
          <SettingList>
            {workspace.recent_failed_distributions.map((failed) => (
              <SettingRow
                key={failed.id}
                label={failed.failure_code ?? t("None")}
                description={failed.platform}
                control={
                  <time className="shrink-0 text-xs text-ink-3" dateTime={failed.created_at}>
                    {new Date(failed.created_at).toLocaleString()}
                  </time>
                }
              />
            ))}
          </SettingList>
        )}
      </SectionCard>
    </>
  );
}
