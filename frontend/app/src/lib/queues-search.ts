const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

export type QueueSearchInput = {
  queue_id?: unknown;
  brand_profile_id?: unknown;
};

export type QueueParams = {
  queueId?: string;
  brandProfileId?: string;
};

export function sanitizeQueueSearch(search: QueueSearchInput) {
  const { queue_id: _queueId, brand_profile_id: _brandProfileId, ...rest } = search;
  return {
    ...rest,
    ...(validUuid(search.queue_id) ? { queue_id: search.queue_id } : {}),
    ...(validUuid(search.brand_profile_id) ? { brand_profile_id: search.brand_profile_id } : {}),
  };
}

export function queueParams(params: URLSearchParams): QueueParams {
  const queueId = params.get("queue_id");
  const brandProfileId = params.get("brand_profile_id");
  return {
    ...(validUuid(queueId) ? { queueId } : {}),
    ...(validUuid(brandProfileId) ? { brandProfileId } : {}),
  };
}
