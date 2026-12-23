import type { Language } from "@/lib/i18n";
import type { WorkspaceEntitlements, WorkspaceRole } from "@/types";

export function formatUsername(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

export function workspaceRoleLabel(t: (message: string) => string, role: WorkspaceRole): string {
  return role === "admin" ? t("Admin") : role === "editor" ? t("Editor") : t("Viewer");
}

export function planTierLabel(
  t: (message: string) => string,
  tier: WorkspaceEntitlements["plan_tier"],
): string {
  const labels: Record<WorkspaceEntitlements["plan_tier"], string> = {
    enterprise: t("Enterprise"),
    free: t("Free"),
    pro: t("Pro"),
    team: t("Team"),
    trial: t("Trial"),
  };
  return labels[tier];
}

export interface PostDateFormatters {
  day: Intl.DateTimeFormat;
  time: Intl.DateTimeFormat;
}

const postDateFormatterCache = new Map<string, PostDateFormatters>();
const maximumCachedPostDateFormatters = 4;

export function postDateFormatters(language: Language, timeZone: string): PostDateFormatters {
  const cacheKey = `${language}\0${timeZone}`;
  const cached = postDateFormatterCache.get(cacheKey);
  if (cached) return cached;
  const created: PostDateFormatters = {
    day: new Intl.DateTimeFormat(language, { day: "numeric", month: "short", timeZone }),
    time: new Intl.DateTimeFormat(language, {
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
    }),
  };
  if (postDateFormatterCache.size >= maximumCachedPostDateFormatters) {
    const oldest = postDateFormatterCache.keys().next().value;
    if (oldest !== undefined) postDateFormatterCache.delete(oldest);
  }
  postDateFormatterCache.set(cacheKey, created);
  return created;
}
