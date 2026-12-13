import { describe, expect, it } from "vite-plus/test";

import { envelope, send } from "../test-support/http";

describe("unknown query parameters", () => {
  it.each([
    "/api/v1/analytics",
    "/api/v1/analytics/dashboard",
    "/api/v1/analytics/posts",
    "/api/v1/brand-profiles",
    "/api/v1/brand-profiles/deleted",
    "/api/v1/calendar",
    "/api/v1/distributions",
    "/api/v1/inbox",
    "/api/v1/posts",
    "/api/v1/queues",
  ])("rejects an undeclared parameter on %s", async (path) => {
    const response = await send({ path: `${path}?unexpected=1`, role: "admin" });
    expect([response.status, response.text]).toEqual([
      400,
      envelope("invalid_request", 'The query parameter "unexpected" is not supported.'),
    ]);
  });
});
