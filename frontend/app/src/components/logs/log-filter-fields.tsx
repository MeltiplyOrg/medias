import { useState, type ReactNode } from "react";
import { FilterChecklist } from "@medias/ui/dropdown-menu";
import { Input } from "@medias/ui/input";
import { FilterSelect } from "@medias/ui/select";

import type { CollectionFilterField } from "@/components/layout/top-toolbar";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { TopToolbarButton } from "@/components/primitives/top-toolbar-button";
import {
  BrandProfileSelect,
  brandProfileFilterLabel,
} from "@/components/workspace/brand-profile-select";
import {
  PlatformFilterSelect,
  platformFilterLabel,
} from "@/components/workspace/platform-filter-select";
import { useI18n } from "@/lib/i18n";
import { formatUsername } from "@/lib/format";
import { isPlatform } from "@medias/domain";
import type { BrandProfile, PlatformAccount } from "@/types";
import {
  LOG_CATEGORIES,
  LOG_MIN_DURATIONS,
  LOG_SOURCES,
  LOG_STATUSES,
  logCategoryLabel,
  logSourceLabel,
  logStatusLabel,
  type LogFilters,
} from "./log-filters";

export interface LogFilterFieldsInput {
  filters: LogFilters;
  canReadAudit: boolean;
  brandProfiles: readonly BrandProfile[];
  channels: readonly PlatformAccount[];
  apiKeys: readonly { id: string; name: string }[];
  apiKeysLoading: boolean;
  onChange: (next: LogFilters) => void;
}

const ANY = "any";
const STATUS_EXAMPLE = "404";
const STATUS_CLASSES = ["2xx", "3xx", "4xx", "5xx"] as const;

function channelLabel(channel: PlatformAccount): string {
  const username = formatUsername(channel.username);
  const displayName = channel.display_name?.trim();
  if (username && displayName && displayName !== username) return `${username} · ${displayName}`;
  return username ?? displayName ?? channel.platform_user_id;
}

function minDurationLabel(duration: number, t: (message: string) => string): string {
  if (duration === 250) return t("≥ 250 ms");
  if (duration === 500) return t("≥ 500 ms");
  if (duration === 1_000) return t("≥ 1 s");
  return t("≥ 3 s");
}

function CommitInput({
  label,
  placeholder,
  value,
  accepts,
  onCommit,
}: {
  label: string;
  placeholder: string;
  value: string;
  accepts?: RegExp;
  onCommit: (value: string | null) => void;
}) {
  const [draft, setDraft] = useState(value);
  const commit = () => {
    const next = draft.trim();
    if (next && accepts && !accepts.test(next)) {
      setDraft(value);
      return;
    }
    if (next !== value) onCommit(next || null);
  };
  return (
    <Input
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        commit();
      }}
      placeholder={placeholder}
      aria-label={label}
      className="h-control-sm w-full border-transparent bg-inset font-mono text-xs shadow-none"
    />
  );
}

function ChecklistField<Value extends string>({
  label,
  allLabel,
  value,
  options,
  onValueChange,
}: {
  label: string;
  allLabel: string;
  value: readonly Value[];
  options: readonly { value: Value; label: string }[];
  onValueChange: (value: Value[]) => void;
}) {
  const { t } = useI18n();
  const summary =
    value.length === 0
      ? allLabel
      : value.length === 1
        ? (options.find((option) => option.value === value[0])?.label ?? value[0])
        : t("{count} selected", { count: value.length });
  return (
    <FilterChecklist
      value={value}
      onValueChange={onValueChange}
      aggregateLabel={allLabel}
      options={options}
      label={label}
      trigger={<TopToolbarButton label={summary} aria-label={label} className="w-full" />}
    />
  );
}

function ChoiceField({
  label,
  anyLabel,
  value,
  options,
  onValueChange,
  disabled,
  summary,
}: {
  label: string;
  anyLabel: string;
  value: string | null;
  options: readonly { value: string; label: string; icon?: ReactNode }[];
  onValueChange: (value: string | null) => void;
  disabled?: boolean;
  summary?: string;
}) {
  const selected = options.find((option) => option.value === value);
  return (
    <FilterSelect
      value={value ?? ANY}
      onValueChange={(next) => onValueChange(next === ANY ? null : next)}
      aggregateOption={{ value: ANY, label: anyLabel }}
      options={options.map((option) => ({
        value: option.value,
        label: option.icon ? (
          <span className="flex min-w-0 items-center gap-2">
            {option.icon}
            <span className="truncate">{option.label}</span>
          </span>
        ) : (
          option.label
        ),
      }))}
      ariaLabel={label}
      disabled={disabled}
      trigger={
        <TopToolbarButton
          label={summary ?? selected?.label ?? value ?? anyLabel}
          className="w-full"
        />
      }
    />
  );
}

function filterField(
  id: string,
  label: string,
  control: (label: string) => ReactNode,
): CollectionFilterField {
  return { id, label, control: control(label) };
}

type UpdateFilters = (partial: Partial<LogFilters>) => void;

function useEventFields(
  filters: LogFilters,
  canReadAudit: boolean,
  update: UpdateFilters,
): CollectionFilterField[] {
  const { t } = useI18n();
  return [
    filterField("status", t("Status"), (label) => (
      <ChecklistField
        label={label}
        allLabel={t("All statuses")}
        value={filters.statuses}
        options={LOG_STATUSES.map((status) => ({
          value: status,
          label: logStatusLabel(status, t),
        }))}
        onValueChange={(statuses) => update({ statuses })}
      />
    )),
    filterField("category", t("Category"), (label) => (
      <ChecklistField
        label={label}
        allLabel={t("All categories")}
        value={filters.categories}
        options={LOG_CATEGORIES.filter((category) => canReadAudit || category !== "audit").map(
          (category) => ({ value: category, label: logCategoryLabel(category, t) }),
        )}
        onValueChange={(categories) => update({ categories })}
      />
    )),
  ];
}

function useOwnerFields(
  { filters, brandProfiles, channels }: LogFilterFieldsInput,
  update: UpdateFilters,
): CollectionFilterField[] {
  const { t } = useI18n();
  const selectedChannel = channels.find((entry) => entry.id === filters.platformAccountId);
  const selectBrand = (brandProfileId: string | null) => {
    const orphaned =
      brandProfileId !== null &&
      selectedChannel &&
      selectedChannel.brand_profile_id !== brandProfileId;
    update({
      brandProfileId,
      platformAccountId: orphaned ? null : filters.platformAccountId,
    });
  };
  const visibleChannels = channels.filter(
    (channel) =>
      (!filters.brandProfileId || channel.brand_profile_id === filters.brandProfileId) &&
      (filters.platforms.length === 0 || filters.platforms.includes(channel.platform)),
  );
  return [
    filterField("brand", t("Brand Profile"), (label) => (
      <BrandProfileSelect
        value={filters.brandProfileId ?? "all"}
        onValueChange={(id) => selectBrand(id === "all" ? null : id)}
        brandProfiles={[...brandProfiles]}
        label={label}
        trigger={
          <TopToolbarButton
            label={brandProfileFilterLabel(filters.brandProfileId, [...brandProfiles], t)}
            className="w-full"
          />
        }
      />
    )),
    filterField("platform", t("Platform"), () => (
      <PlatformFilterSelect
        value={filters.platforms}
        onValueChange={(platforms) => update({ platforms: platforms.filter(isPlatform) })}
        trigger={
          <TopToolbarButton label={platformFilterLabel(filters.platforms, t)} className="w-full" />
        }
      />
    )),
    filterField("channel", t("Channel"), (label) => (
      <ChoiceField
        label={label}
        anyLabel={t("Any channel")}
        value={filters.platformAccountId}
        summary={selectedChannel && channelLabel(selectedChannel)}
        options={visibleChannels.map((channel) => ({
          value: channel.id,
          label: channelLabel(channel),
          icon: <PlatformIcon provider={channel.platform} className="size-3.5" />,
        }))}
        onValueChange={(platformAccountId) => update({ platformAccountId })}
      />
    )),
  ];
}

function useOriginFields(
  { filters, apiKeys, apiKeysLoading }: LogFilterFieldsInput,
  update: UpdateFilters,
): CollectionFilterField[] {
  const { t } = useI18n();
  return [
    filterField("source", t("Source"), (label) => (
      <ChecklistField
        label={label}
        allLabel={t("All sources")}
        value={filters.sources}
        options={LOG_SOURCES.map((source) => ({
          value: source,
          label: logSourceLabel(source, t),
        }))}
        onValueChange={(sources) => update({ sources })}
      />
    )),
    filterField("api-key", t("API Key"), (label) => (
      <ChoiceField
        label={label}
        anyLabel={t("Any API key")}
        value={filters.apiKeyId}
        options={apiKeys.map((key) => ({ value: key.id, label: key.name }))}
        disabled={apiKeysLoading}
        onValueChange={(apiKeyId) => update({ apiKeyId })}
      />
    )),
    filterField("duration", t("Minimum Duration"), (label) => (
      <ChoiceField
        label={label}
        anyLabel={t("Any")}
        value={filters.minDurationMs === null ? null : String(filters.minDurationMs)}
        options={LOG_MIN_DURATIONS.map((duration) => ({
          value: String(duration),
          label: minDurationLabel(duration, t),
        }))}
        onValueChange={(duration) =>
          update({ minDurationMs: duration === null ? null : Number(duration) })
        }
      />
    )),
  ];
}

const TEXT_FILTERS = [
  { id: "route", key: "route", placeholder: "/api/v1/posts" },
  { id: "action", key: "action", placeholder: "distribution.publish" },
  { id: "error", key: "errorCode", placeholder: "provider_error" },
] as const;

function useRequestFields(filters: LogFilters, update: UpdateFilters): CollectionFilterField[] {
  const { t } = useI18n();
  const exactStatus = /^\d{3}$/.test(filters.httpStatus ?? "") ? (filters.httpStatus ?? "") : "";
  const labels = { route: t("Route"), action: t("Action"), errorCode: t("Error Code") };
  return [
    filterField("http", t("HTTP Status"), (label) => (
      <div className="grid w-full grid-cols-2 gap-1">
        <ChoiceField
          label={label}
          anyLabel={t("Any")}
          value={filters.httpStatus}
          options={STATUS_CLASSES.map((value) => ({ value, label: value }))}
          onValueChange={(httpStatus) => update({ httpStatus })}
        />
        <CommitInput
          key={filters.httpStatus ?? ""}
          label={t("Exact status code")}
          placeholder={STATUS_EXAMPLE}
          value={exactStatus}
          accepts={/^[1-5]\d{2}$/}
          onCommit={(httpStatus) => update({ httpStatus })}
        />
      </div>
    )),
    ...TEXT_FILTERS.map(({ id, key, placeholder }) =>
      filterField(id, labels[key], (label) => (
        <CommitInput
          key={filters[key] ?? ""}
          label={label}
          placeholder={placeholder}
          value={filters[key] ?? ""}
          onCommit={(value) => update({ [key]: value })}
        />
      )),
    ),
  ];
}

export function useLogFilterFields(input: LogFilterFieldsInput): CollectionFilterField[] {
  const { filters, canReadAudit, onChange } = input;
  const update = (partial: Partial<LogFilters>) => onChange({ ...filters, ...partial });
  return [
    ...useEventFields(filters, canReadAudit, update),
    ...useOwnerFields(input, update),
    ...useOriginFields(input, update),
    ...useRequestFields(filters, update),
  ];
}
