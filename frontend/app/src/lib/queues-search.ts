import { parseDate } from "@internationalized/date";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type QueueCalendarPeriod = "month" | "week";

export function validUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function validCalendarDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    parseDate(value);
    return true;
  } catch {
    return false;
  }
}

function validPeriod(value: unknown): value is QueueCalendarPeriod {
  return value === "month" || value === "week";
}

export type QueueCalendarSearchInput = {
  queue_id?: unknown;
  brand_profile_id?: unknown;
  date?: unknown;
  period?: unknown;
};

export type QueueCalendarParams = {
  queueId?: string;
  brandProfileId?: string;
  date?: string;
  period?: QueueCalendarPeriod;
};

export function sanitizeQueueCalendarSearch(search: QueueCalendarSearchInput) {
  const {
    queue_id: _queueId,
    brand_profile_id: _brandProfileId,
    date: _date,
    period: _period,
    ...rest
  } = search;
  return {
    ...rest,
    ...(validUuid(search.queue_id) ? { queue_id: search.queue_id } : {}),
    ...(validUuid(search.brand_profile_id) ? { brand_profile_id: search.brand_profile_id } : {}),
    ...(validCalendarDate(search.date) ? { date: search.date } : {}),
    ...(validPeriod(search.period) ? { period: search.period } : {}),
  };
}

export function queueCalendarParams(params: URLSearchParams): QueueCalendarParams {
  const queueId = params.get("queue_id");
  const brandProfileId = params.get("brand_profile_id");
  const date = params.get("date");
  const period = params.get("period");
  return {
    ...(validUuid(queueId) ? { queueId } : {}),
    ...(validUuid(brandProfileId) ? { brandProfileId } : {}),
    ...(validCalendarDate(date) ? { date } : {}),
    ...(validPeriod(period) ? { period } : {}),
  };
}
