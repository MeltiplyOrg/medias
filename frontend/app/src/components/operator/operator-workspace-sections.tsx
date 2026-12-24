import { Field, FieldList, SectionCard, SettingList, SettingRow } from "@medias/ui/section-card";
import { StatusPill } from "@medias/ui/status-pill";

import { useI18n } from "@/lib/i18n";
import type { OperatorWorkspaceDetail } from "@/lib/operator-api";

import { planTierLabel, workspaceRoleLabel } from "@/lib/format";
import { formatStorage } from "@/lib/format-storage";
import { platformDisplayName } from "@/lib/platforms";

function overrideSummary(
  t: (message: string) => string,
  overrides: OperatorWorkspaceDetail["entitlements"]["overrides"],
): string {
  const { connected_accounts, daily_publishes, storage_bytes } = overrides;
  const set = [
    [t("Max connected accounts"), connected_accounts],
    [t("Max daily publishes"), daily_publishes],
    [t("Max storage bytes"), storage_bytes === null ? null : formatStorage(storage_bytes)],
  ].flatMap(([label, value]) => (value === null ? [] : [`${label}: ${value}`]));
  return set.join(" · ") || t("None");
}

export function UsageSection({ workspace }: { workspace: OperatorWorkspaceDetail }) {
  const { t, tStatus } = useI18n();
  const { entitlements, usage } = workspace;
  return (
    <SectionCard aria-label={t("Details")} title={t("Details")}>
      <FieldList>
        <Field label={t("Plan tier")}>{planTierLabel(t, entitlements.plan_tier)}</Field>
        <Field label={t("Status")}>{tStatus(entitlements.status)}</Field>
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
        <Field label={t("Overrides")}>{overrideSummary(t, entitlements.overrides)}</Field>
      </FieldList>
    </SectionCard>
  );
}

export function ListsSection({ workspace }: { workspace: OperatorWorkspaceDetail }) {
  const { t, tStatus } = useI18n();
  return (
    <>
      <SectionCard aria-label={t("Members")} title={t("Members")}>
        <SettingList>
          {workspace.members.map((member) => (
            <SettingRow
              key={member.user_id}
              label={member.display_name ?? member.email}
              description={
                <span className="wrap-anywhere">{`${member.email} · ${workspaceRoleLabel(t, member.role)}`}</span>
              }
              control={<StatusPill tone="neutral">{tStatus(member.status)}</StatusPill>}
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
              description={platformDisplayName(channel.platform)}
              control={<StatusPill tone="neutral">{tStatus(channel.connection_status)}</StatusPill>}
            />
          ))}
        </SettingList>
      </SectionCard>
      <SectionCard
        aria-label={t("Failed publishes")}
        className="@container"
        title={t("Failed publishes")}
      >
        {workspace.recent_failed_distributions.length === 0 ? (
          <p className="text-sm text-ink-3">{t("No failed publishes.")}</p>
        ) : (
          <SettingList>
            {workspace.recent_failed_distributions.map((failed) => (
              <SettingRow
                key={failed.id}
                label={failed.failure_code ?? t("None")}
                description={platformDisplayName(failed.platform)}
                control={
                  <time
                    className="block max-w-24 text-right text-xs text-ink-3 @sm:max-w-none"
                    dateTime={failed.created_at}
                  >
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
