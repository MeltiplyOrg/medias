import { describe, expect, it } from "vite-plus/test";

import { postsDraftParam, resolvePostsStatusFilter } from "./posts-search";

describe("resolvePostsStatusFilter", () => {
  it.each([
    ["scheduled", "scheduled"],
    ["draft", "draft"],
    ["published", "published"],
    ["failed", "failed"],
    ["other", "all"],
    [null, "all"],
  ])("resolves %s", (input, expected) => {
    expect(resolvePostsStatusFilter(input)).toBe(expected);
  });
});

describe("postsDraftParam", () => {
  it("returns draft only for a draft status", () => {
    expect(postsDraftParam({ status: "draft" })).toBe("draft");
    expect(postsDraftParam({ status: "scheduled" })).toBeUndefined();
    expect(postsDraftParam({})).toBeUndefined();
  });
});
