import { describe, expect, it } from "vite-plus/test";

import { contractSuccessBody } from "@/test/contract-fixtures";
import type { Distribution, Post } from "@/types";
import { resolvePostProgress, resolveStageTime } from "./post-journey";
import { toPostRow } from "./post-row";

const basePost = contractSuccessBody<Post>("getPost");
const baseDistribution = contractSuccessBody<Distribution>("getDistribution");
const createdAt = "2026-07-01T00:00:00Z";
const scheduledAt = "2026-07-11T00:00:00Z";
const halfway = Date.parse("2026-07-06T00:00:00Z");

function progressFor(status: Distribution["status"], options: { media?: boolean } = {}) {
  const row = toPostRow(
    {
      ...basePost,
      attachments: options.media === false ? [] : basePost.attachments,
      distributions: [
        {
          ...baseDistribution,
          created_at: createdAt,
          publication: null,
          scheduled_at: scheduledAt,
          status,
        },
      ],
      status: "active",
      targets: [],
    },
    new Map(),
  );
  return resolvePostProgress(row, row.channels[0], halfway);
}

describe("post progress", () => {
  it.each([
    ["scheduled", "scheduled", "accent", 0.5],
    ["queued", "publishing", "accent", "busy"],
    ["processing", "publishing", "accent", "busy"],
    ["awaiting_provider", "publishing", "accent", "busy"],
    ["failed", "publishing", "red", 0],
    ["needs_reconciliation", "publishing", "orange", 0],
    ["cancel_requested", "scheduled", "orange", "busy"],
    ["cancelled", "scheduled", "neutral", 0],
    ["delivered", "published", "neutral", 0],
    ["published", "published", "green", 0],
  ] as const)("places a %s channel at %s", (status, stage, tone, progress) => {
    const result = progressFor(status);

    expect(result.stages[result.current]).toBe(stage);
    expect(result).toMatchObject({ status, tone, progress });
  });

  it("leaves the media step out of a text-only post", () => {
    expect(progressFor("scheduled", { media: false }).stages).toEqual([
      "draft",
      "scheduled",
      "publishing",
      "published",
    ]);
  });

  it.each([
    ["with media", basePost.attachments, "media"],
    ["without media", [], "draft"],
  ])("stops a draft %s before scheduling", (_, attachments, stage) => {
    const row = toPostRow(
      { ...basePost, attachments, distributions: [], status: "draft", targets: [] },
      new Map(),
    );

    const result = resolvePostProgress(row, undefined, halfway);

    expect(result.stages[result.current]).toBe(stage);
    expect(result).toMatchObject({ scheduled: false, live: false, progress: 0 });
  });

  it("does not call a saved destination scheduled", () => {
    const row = toPostRow(
      {
        ...basePost,
        distributions: [],
        status: "active",
        targets: [
          { ...basePost.targets[0], platform_account_id: "account-1", attachment_ids: null },
        ],
      },
      new Map(),
    );

    expect(resolvePostProgress(row, row.channels[0], halfway).scheduled).toBe(false);
    expect(resolveStageTime("scheduled", row, row.channels[0])).toBeNull();
  });
});
