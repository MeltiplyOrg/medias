import type { AutomationEnv } from "./env";

export const DEFAULT_ACTIVITY_LOG_RETENTION_DAYS = 90;
const MIN_ACTIVITY_LOG_RETENTION_DAYS = 7;
const MAX_ACTIVITY_LOG_RETENTION_DAYS = 90;

export function activityLogRetentionDays(
  env: Pick<AutomationEnv, "ACTIVITY_LOG_RETENTION_DAYS">,
): number {
  const raw = env.ACTIVITY_LOG_RETENTION_DAYS?.trim();
  if (!raw) return DEFAULT_ACTIVITY_LOG_RETENTION_DAYS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_ACTIVITY_LOG_RETENTION_DAYS;
  const days = Math.trunc(parsed);
  return Math.min(MAX_ACTIVITY_LOG_RETENTION_DAYS, Math.max(MIN_ACTIVITY_LOG_RETENTION_DAYS, days));
}
