import type { BrandProfile, PlatformAccount } from "@/types";
import { formatLogDuration, shortId, type LogFilters } from "./log-filters";

export interface FilterPill {
  key: string;
  label: string;
  title?: string;
  removeLabel?: string;
  remove: () => void;
}

function channelLabel(channel: PlatformAccount): string {
  const username = channel.username?.trim();
  const displayName = channel.display_name?.trim();
  const handle = username ? (username.startsWith("@") ? username : `@${username}`) : null;
  if (handle && displayName && displayName !== handle) return `${handle} · ${displayName}`;
  return handle ?? displayName ?? channel.platform_user_id;
}

function identityPills(
  filters: LogFilters,
  brandProfiles: readonly BrandProfile[],
  channels: readonly PlatformAccount[],
  apiKeys: readonly { id: string; name: string }[],
  onChange: (next: LogFilters) => void,
): FilterPill[] {
  const pills: FilterPill[] = [];
  if (filters.brandProfileId) {
    const name =
      brandProfiles.find((entry) => entry.id === filters.brandProfileId)?.name ??
      shortId(filters.brandProfileId);
    pills.push({
      key: "brand",
      label: `brand:${name}`,
      title: name,
      remove: () => onChange({ ...filters, brandProfileId: null }),
    });
  }
  if (filters.platformAccountId) {
    const channel = channels.find((entry) => entry.id === filters.platformAccountId);
    const name = channel ? channelLabel(channel) : shortId(filters.platformAccountId);
    pills.push({
      key: "channel",
      label: `channel:${name}`,
      title: name,
      remove: () => onChange({ ...filters, platformAccountId: null }),
    });
  }
  if (filters.apiKeyId) {
    const name =
      apiKeys.find((entry) => entry.id === filters.apiKeyId)?.name ?? shortId(filters.apiKeyId);
    pills.push({
      key: "api-key",
      label: `key:${name}`,
      title: name,
      remove: () => onChange({ ...filters, apiKeyId: null }),
    });
  }
  if (filters.traceId) {
    pills.push({
      key: "trace",
      label: `trace:${shortId(filters.traceId, 8)}`,
      title: filters.traceId,
      remove: () => onChange({ ...filters, traceId: null }),
    });
  }
  return pills;
}

function attributePills(filters: LogFilters, onChange: (next: LogFilters) => void): FilterPill[] {
  const pills: FilterPill[] = [];
  if (filters.httpStatus) {
    pills.push({
      key: "http",
      label: `http:${filters.httpStatus}`,
      remove: () => onChange({ ...filters, httpStatus: null }),
    });
  }
  if (filters.route) {
    pills.push({
      key: "route",
      label: `route:${filters.route}`,
      title: filters.route,
      remove: () => onChange({ ...filters, route: null }),
    });
  }
  if (filters.action) {
    pills.push({
      key: "action",
      label: `action:${filters.action}`,
      title: filters.action,
      remove: () => onChange({ ...filters, action: null }),
    });
  }
  if (filters.errorCode) {
    pills.push({
      key: "error",
      label: `error:${filters.errorCode}`,
      title: filters.errorCode,
      remove: () => onChange({ ...filters, errorCode: null }),
    });
  }
  if (filters.minDurationMs !== null) {
    pills.push({
      key: "duration",
      label: `duration:>=${formatLogDuration(filters.minDurationMs)}`,
      remove: () => onChange({ ...filters, minDurationMs: null }),
    });
  }
  return pills;
}

function listPills(filters: LogFilters, onChange: (next: LogFilters) => void): FilterPill[] {
  return [
    ...filters.platforms.map((platform) => ({
      key: `platform-${platform}`,
      label: `platform:${platform}`,
      remove: () =>
        onChange({
          ...filters,
          platforms: filters.platforms.filter((entry) => entry !== platform),
        }),
    })),
    ...filters.categories.map((category) => ({
      key: `category-${category}`,
      label: `category:${category}`,
      remove: () =>
        onChange({
          ...filters,
          categories: filters.categories.filter((entry) => entry !== category),
        }),
    })),
    ...filters.statuses.map((status) => ({
      key: `status-${status}`,
      label: `status:${status}`,
      remove: () =>
        onChange({ ...filters, statuses: filters.statuses.filter((entry) => entry !== status) }),
    })),
    ...filters.sources.map((source) => ({
      key: `source-${source}`,
      label: `source:${source}`,
      remove: () =>
        onChange({ ...filters, sources: filters.sources.filter((entry) => entry !== source) }),
    })),
  ];
}

export function buildFilterPills({
  filters,
  brandProfiles,
  channels,
  apiKeys,
  onChange,
}: {
  filters: LogFilters;
  brandProfiles: readonly BrandProfile[];
  channels: readonly PlatformAccount[];
  apiKeys: readonly { id: string; name: string }[];
  onChange: (next: LogFilters) => void;
}): FilterPill[] {
  return [
    ...identityPills(filters, brandProfiles, channels, apiKeys, onChange),
    ...listPills(filters, onChange),
    ...attributePills(filters, onChange),
  ].sort((left, right) => left.key.localeCompare(right.key));
}
