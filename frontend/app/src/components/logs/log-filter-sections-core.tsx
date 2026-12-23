import { useState } from "react";
import { Check, Search } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { Switch } from "@medias/ui/switch";
import { cn } from "@medias/ui/utils";

import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { formatUsername } from "@/lib/format";
import { platformDisplayName } from "@/lib/platforms";
import { brandProfileColorClass, type BrandProfile, type PlatformAccount } from "@/types";
import { CheckChip, ChoiceChip, FilterSection, toggleList } from "./log-filter-controls";
import {
  LOG_CATEGORIES,
  LOG_PLATFORMS,
  LOG_STATUSES,
  logCategoryLabel,
  logStatusLabel,
  type LogFilters,
} from "./log-filters";

type UpdateFilters = (partial: Partial<LogFilters>) => void;

export function BrandSection({
  filters,
  brandProfiles,
  channels,
  update,
}: {
  filters: LogFilters;
  brandProfiles: readonly BrandProfile[];
  channels: readonly PlatformAccount[];
  update: UpdateFilters;
}) {
  const { t } = useI18n();
  const selectBrand = (brandProfileId: string | null) => {
    let platformAccountId = filters.platformAccountId;
    if (brandProfileId !== null && platformAccountId !== null) {
      const selected = channels.find((channel) => channel.id === platformAccountId);
      if (selected && selected.brand_profile_id !== brandProfileId) platformAccountId = null;
    }
    update({ brandProfileId, platformAccountId });
  };
  return (
    <FilterSection label={t("Brand Profile")}>
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t("Brand Profile")}>
        <ChoiceChip selected={filters.brandProfileId === null} onClick={() => selectBrand(null)}>
          {t("All Brand Profiles")}
        </ChoiceChip>
        {brandProfiles.map((profile) => (
          <ChoiceChip
            key={profile.id}
            selected={filters.brandProfileId === profile.id}
            onClick={() => selectBrand(profile.id)}
          >
            <span
              className={cn(
                "size-2.5 shrink-0 rounded-full",
                brandProfileColorClass(profile.color),
              )}
              aria-hidden="true"
            />
            <span className="truncate">{profile.name}</span>
          </ChoiceChip>
        ))}
      </div>
    </FilterSection>
  );
}

function channelLabel(channel: PlatformAccount): string {
  const username = formatUsername(channel.username);
  const displayName = channel.display_name?.trim();
  if (username && displayName && displayName !== username) return `${username} · ${displayName}`;
  return username ?? displayName ?? channel.platform_user_id;
}

function ChannelChoices({
  channels,
  selectedId,
  onSelect,
}: {
  channels: PlatformAccount[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t("Channel")}
      className="max-h-40 space-y-0.5 overflow-y-auto overscroll-contain rounded-control border border-line p-1"
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-pressed={selectedId === null}
        onClick={() => onSelect(null)}
        className={cn(
          "h-auto min-h-0 w-full justify-start gap-1.5 rounded-xs px-2 py-1 text-left text-xs font-normal hover:bg-hover",
          selectedId === null ? "bg-accent-tint text-accent-ink" : "text-ink-2",
        )}
      >
        <span className="flex-1">{t("Any channel")}</span>
        {selectedId === null && <Check className="size-3.5" />}
      </Button>
      {channels.map((channel) => {
        const selected = selectedId === channel.id;
        return (
          <Button
            key={channel.id}
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={selected}
            onClick={() => onSelect(selected ? null : channel.id)}
            className={cn(
              "h-auto min-h-0 w-full justify-start gap-1.5 rounded-xs px-2 py-1 text-left text-xs font-normal hover:bg-hover",
              selected ? "bg-accent-tint text-accent-ink" : "text-ink-2",
            )}
          >
            <PlatformIcon provider={channel.platform} className="size-3.5" />
            <span className="min-w-0 flex-1 truncate">{channelLabel(channel)}</span>
            {selected && <Check className="size-3.5 shrink-0" />}
          </Button>
        );
      })}
      {channels.length === 0 && (
        <p className="px-2 py-1 text-xs text-ink-3">{t("No channels match.")}</p>
      )}
    </div>
  );
}

export function ChannelSection({
  filters,
  channels,
  update,
}: {
  filters: LogFilters;
  channels: readonly PlatformAccount[];
  update: UpdateFilters;
}) {
  const { t } = useI18n();
  const [channelSearch, setChannelSearch] = useState("");
  const visibleChannels = channels.filter((channel) => {
    if (filters.brandProfileId && channel.brand_profile_id !== filters.brandProfileId) return false;
    if (filters.platforms.length > 0 && !filters.platforms.includes(channel.platform)) return false;
    const query = channelSearch.trim().toLowerCase();
    if (!query) return true;
    const haystack = [
      channel.username ?? "",
      channel.display_name ?? "",
      channel.platform_user_id,
      platformDisplayName(channel.platform),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
  return (
    <FilterSection label={t("Channel")}>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-ink-3"
          aria-hidden="true"
        />
        <Input
          value={channelSearch}
          onChange={(event) => setChannelSearch(event.target.value)}
          placeholder={t("Search channels…")}
          aria-label={t("Search channels")}
          className="h-8 pl-7 text-xs"
        />
      </div>
      <ChannelChoices
        channels={visibleChannels}
        selectedId={filters.platformAccountId}
        onSelect={(platformAccountId) => update({ platformAccountId })}
      />
    </FilterSection>
  );
}

export function PlatformSection({
  filters,
  update,
}: {
  filters: LogFilters;
  update: UpdateFilters;
}) {
  const { t } = useI18n();
  return (
    <FilterSection label={t("Platform")}>
      <div className="flex flex-wrap gap-1.5">
        {LOG_PLATFORMS.map((platform) => (
          <CheckChip
            key={platform}
            checked={filters.platforms.includes(platform)}
            onChange={() => update({ platforms: toggleList(filters.platforms, platform) })}
          >
            <PlatformIcon provider={platform} className="size-3.5" />
            {platformDisplayName(platform)}
          </CheckChip>
        ))}
      </div>
    </FilterSection>
  );
}

export function CategorySection({
  filters,
  canReadAudit,
  update,
}: {
  filters: LogFilters;
  canReadAudit: boolean;
  update: UpdateFilters;
}) {
  const { t } = useI18n();
  const options = LOG_CATEGORIES.filter((category) => canReadAudit || category !== "audit");
  return (
    <FilterSection label={t("Category")}>
      <div className="flex flex-wrap gap-1.5">
        {options.map((category) => (
          <CheckChip
            key={category}
            checked={filters.categories.includes(category)}
            onChange={() => update({ categories: toggleList(filters.categories, category) })}
          >
            {logCategoryLabel(category, t)}
          </CheckChip>
        ))}
      </div>
    </FilterSection>
  );
}

export function StatusSection({ filters, update }: { filters: LogFilters; update: UpdateFilters }) {
  const { t } = useI18n();
  const errorsOnly = filters.statuses.length === 1 && filters.statuses[0] === "failed";
  return (
    <FilterSection label={t("Status")}>
      <div className="flex flex-wrap gap-1.5">
        {LOG_STATUSES.map((status) => (
          <CheckChip
            key={status}
            checked={filters.statuses.includes(status)}
            onChange={() => update({ statuses: toggleList(filters.statuses, status) })}
          >
            {logStatusLabel(status, t)}
          </CheckChip>
        ))}
      </div>
      <div className="mt-1.5 flex items-center justify-between rounded-control bg-inset px-2.5 py-1.5">
        <span className="text-xs text-ink-2">{t("Errors only")}</span>
        <Switch
          checked={errorsOnly}
          onCheckedChange={(checked) => update({ statuses: checked ? ["failed"] : [] })}
          aria-label={t("Errors only")}
        />
      </div>
    </FilterSection>
  );
}
