import type { BrandProfile, PlatformAccount } from "@/types";
import type { LogFilters } from "./log-filters";
import {
  BrandSection,
  CategorySection,
  ChannelSection,
  PlatformSection,
  StatusSection,
} from "./log-filter-sections-core";
import {
  ApiKeySection,
  ErrorCodeSection,
  HttpStatusSection,
  MinDurationSection,
  RouteActionSection,
  SourceSection,
} from "./log-filter-sections-advanced";

export function LogFilterSections({
  filters,
  canReadAudit,
  brandProfiles,
  channels,
  apiKeys,
  apiKeysLoading,
  onChange,
}: {
  filters: LogFilters;
  canReadAudit: boolean;
  brandProfiles: readonly BrandProfile[];
  channels: readonly PlatformAccount[];
  apiKeys: readonly { id: string; name: string }[];
  apiKeysLoading: boolean;
  onChange: (next: LogFilters) => void;
}) {
  const update = (partial: Partial<LogFilters>) => onChange({ ...filters, ...partial });
  return (
    <>
      <BrandSection
        filters={filters}
        brandProfiles={brandProfiles}
        channels={channels}
        update={update}
      />
      <ChannelSection filters={filters} channels={channels} update={update} />
      <PlatformSection filters={filters} update={update} />
      <CategorySection filters={filters} canReadAudit={canReadAudit} update={update} />
      <StatusSection filters={filters} update={update} />
      <HttpStatusSection filters={filters} update={update} />
      <RouteActionSection filters={filters} update={update} />
      <ApiKeySection filters={filters} apiKeys={apiKeys} loading={apiKeysLoading} update={update} />
      <SourceSection filters={filters} update={update} />
      <MinDurationSection filters={filters} update={update} />
      <ErrorCodeSection filters={filters} update={update} />
    </>
  );
}
