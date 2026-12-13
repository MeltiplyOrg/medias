import { describe, expect, it } from "vite-plus/test";

import { queueCalendarParams, sanitizeQueueCalendarSearch } from "./queues-search";

describe("queue calendar search", () => {
  it("keeps a deep-linked queue, calendar date, and period", () => {
    const queueId = "123e4567-e89b-42d3-a456-426614174000";
    const brandProfileId = "123e4567-e89b-42d3-a456-426614174001";

    const search = {
      queue_id: queueId,
      brand_profile_id: brandProfileId,
      date: "2028-02-29",
      period: "month",
      view: "ignored-extra",
    };
    expect(sanitizeQueueCalendarSearch(search)).toEqual({
      queue_id: queueId,
      brand_profile_id: brandProfileId,
      date: "2028-02-29",
      period: "month",
      view: "ignored-extra",
    });
    expect(
      queueCalendarParams(
        new URLSearchParams(
          `queue_id=${queueId}&brand_profile_id=${brandProfileId}&date=2028-02-29&period=month`,
        ),
      ),
    ).toEqual({ queueId, brandProfileId, date: "2028-02-29", period: "month" });
  });

  it("drops malformed calendar values instead of throwing during fresh loads", () => {
    expect(
      sanitizeQueueCalendarSearch({
        queue_id: "not-a-queue",
        brand_profile_id: "not-a-profile",
        date: "2028-02-30",
        period: "year",
      }),
    ).toEqual({});
    expect(
      queueCalendarParams(
        new URLSearchParams(
          "queue_id=not-a-queue&brand_profile_id=not-a-profile&date=2028-02-30&period=year",
        ),
      ),
    ).toEqual({});
  });
});
