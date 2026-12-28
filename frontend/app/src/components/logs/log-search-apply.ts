import { parseLogSearchInput } from "./log-filters";
import type { LogFilters } from "./log-filter-types";
import type { BrandProfile, PlatformAccount } from "@/types";

export interface ApplyLogSearchContext {
  filters: LogFilters;
  brandProfiles: readonly BrandProfile[];
  channels: readonly PlatformAccount[];
  apiKeys: readonly { id: string; name: string }[];
  canReadAudit: boolean;
  onChange: (next: LogFilters) => void;
}

function resolveBrand(brand: string, brandProfiles: readonly BrandProfile[]): string | null {
  const query = brand.toLowerCase();
  return (
    brandProfiles.find((profile) => profile.id === brand || profile.name.toLowerCase() === query)
      ?.id ?? null
  );
}

function resolveChannel(channel: string, channels: readonly PlatformAccount[]): string | null {
  const query = channel.replace(/^@/, "").toLowerCase();
  return (
    channels.find(
      (entry) =>
        entry.id === channel ||
        entry.username?.toLowerCase() === query ||
        entry.display_name?.toLowerCase() === query,
    )?.id ?? null
  );
}

function resolveApiKey(
  key: string,
  apiKeys: readonly { id: string; name: string }[],
): string | null {
  const query = key.toLowerCase();
  return (
    apiKeys.find((entry) => entry.id === key || entry.name.toLowerCase() === query)?.id ?? null
  );
}

function applyResolvedReferences(
  next: LogFilters,
  parsed: ReturnType<typeof parseLogSearchInput>,
  context: ApplyLogSearchContext,
  invalid: string[],
): LogFilters {
  let { brandProfileId, platformAccountId, apiKeyId } = next;
  if (parsed.brand !== undefined) {
    const resolved = resolveBrand(parsed.brand, context.brandProfiles);
    if (resolved) brandProfileId = resolved;
    else invalid.push(`brand:${parsed.brand}`);
  }
  if (parsed.channel !== undefined) {
    const resolved = resolveChannel(parsed.channel, context.channels);
    if (resolved) platformAccountId = resolved;
    else invalid.push(`channel:${parsed.channel}`);
  }
  if (parsed.apiKey !== undefined) {
    const resolved = resolveApiKey(parsed.apiKey, context.apiKeys);
    if (resolved) apiKeyId = resolved;
    else invalid.push(`key:${parsed.apiKey}`);
  }
  return { ...next, brandProfileId, platformAccountId, apiKeyId };
}

export interface ApplyLogSearchResult {
  draft: string;
  invalid: string[];
}

export function applyLogSearchDraft(
  draft: string,
  context: ApplyLogSearchContext,
): ApplyLogSearchResult {
  const parsed = parseLogSearchInput(draft, { canReadAudit: context.canReadAudit });
  const invalid = [...parsed.invalid];
  let next: LogFilters = {
    ...context.filters,
    q: parsed.text,
    ...(parsed.statuses !== undefined ? { statuses: parsed.statuses } : {}),
    ...(parsed.platforms !== undefined ? { platforms: parsed.platforms } : {}),
    ...(parsed.categories !== undefined ? { categories: parsed.categories } : {}),
    ...(parsed.sources !== undefined ? { sources: parsed.sources } : {}),
    ...(parsed.httpStatus !== undefined ? { httpStatus: parsed.httpStatus } : {}),
    ...(parsed.route !== undefined ? { route: parsed.route } : {}),
    ...(parsed.action !== undefined ? { action: parsed.action } : {}),
    ...(parsed.errorCode !== undefined ? { errorCode: parsed.errorCode } : {}),
    ...(parsed.traceId !== undefined ? { traceId: parsed.traceId } : {}),
  };
  next = applyResolvedReferences(next, parsed, context, invalid);
  context.onChange(next);
  return {
    draft: invalid.length > 0 ? [...invalid, parsed.text].filter(Boolean).join(" ") : parsed.text,
    invalid,
  };
}
