import { describe, expect, it } from "vite-plus/test";

import { queueParams, sanitizeQueueSearch } from "./queues-search";

describe("queue search", () => {
  it("keeps a deep-linked queue and its Brand Profile", () => {
    const queueId = "123e4567-e89b-42d3-a456-426614174000";
    const brandProfileId = "123e4567-e89b-42d3-a456-426614174001";
    const search = { queue_id: queueId, brand_profile_id: brandProfileId, view: "ignored-extra" };

    expect(sanitizeQueueSearch(search)).toEqual(search);
    expect(
      queueParams(new URLSearchParams(`queue_id=${queueId}&brand_profile_id=${brandProfileId}`)),
    ).toEqual({ queueId, brandProfileId });
  });

  it("drops malformed values instead of throwing during fresh loads", () => {
    expect(
      sanitizeQueueSearch({ queue_id: "not-a-queue", brand_profile_id: "not-a-profile" }),
    ).toEqual({});
    expect(
      queueParams(new URLSearchParams("queue_id=not-a-queue&brand_profile_id=not-a-profile")),
    ).toEqual({});
  });
});
