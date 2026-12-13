import { describe, expect, it } from "vite-plus/test";
import type { ChannelDraft } from "./channel-drafts";
import { attachmentEntry, capability, draft, translate } from "./composer-test-fixtures";
import {
  queueValidationError,
  validateSubmission,
  type SubmissionInput,
} from "./composer-validation";

function submission(changes: Partial<SubmissionInput> = {}): SubmissionInput {
  return {
    type: "now",
    drafts: [draft("facebook")],
    attachments: [],
    selectedProfileIds: ["profile-a"],
    ownerProfileId: "profile-a",
    profileNames: new Map([["profile-a", "Alpha"]]),
    sharedContent: "Caption",
    scheduleIsValid: true,
    scheduleIsPast: false,
    queueError: null,
    capabilitiesPending: false,
    providerErrors: [],
    t: translate,
    ...changes,
  };
}

describe("composer validation", () => {
  it("accepts a complete publication", () => {
    expect(validateSubmission(submission())).toEqual([]);
  });

  it("needs only a Brand Profile and some content for a draft", () => {
    expect(
      validateSubmission(
        submission({
          type: "draft",
          drafts: [],
          ownerProfileId: null,
          sharedContent: " ",
          capabilitiesPending: true,
        }),
      ),
    ).toEqual([
      "Select a Brand Profile before publishing.",
      "Post must contain text content or at least one media item.",
    ]);
  });

  it("lists destination, composition, limit, and provider errors in that order", () => {
    expect(
      validateSubmission(
        submission({
          type: "schedule",
          drafts: [],
          scheduleIsValid: false,
          capabilitiesPending: true,
          providerErrors: ["Provider choice missing."],
        }),
      ),
    ).toEqual([
      "Please select at least one destination channel.",
      "Alpha: select at least one destination channel.",
      "Please provide a valid schedule date and time.",
      "Platform publishing limits are still loading; try again in a moment.",
      "Provider choice missing.",
    ]);
  });

  it("rejects oversized shared text before any draft request", () => {
    expect(
      validateSubmission(
        submission({ type: "draft", drafts: [], sharedContent: "🚀".repeat(10_001) }),
      ),
    ).toEqual(["Post text exceeds the 10000-character limit."]);
    expect(
      validateSubmission(
        submission({ type: "draft", drafts: [], sharedContent: "🚀".repeat(10_000) }),
      ),
    ).toEqual([]);
  });

  it("rejects a past schedule with a future-time message", () => {
    expect(validateSubmission(submission({ type: "schedule", scheduleIsPast: true }))).toContain(
      "Choose a future date and time to schedule this post.",
    );
  });

  it("uses the detailed queue validation error", () => {
    expect(
      validateSubmission(submission({ type: "queue", queueError: "Queue mismatch detail." })),
    ).toEqual(["Queue mismatch detail."]);
  });

  it("names a creation-failed attachment and offers retry or removal when saving a draft", () => {
    expect(
      validateSubmission(
        submission({
          type: "draft",
          attachments: [attachmentEntry(null, { name: "broken.png", uploadStatus: "failed" })],
        }),
      ),
    ).toContain("Attachment broken.png failed. Retry or replace it, or remove it before saving.");
  });

  it("does not silently include a cancelled upload in a saved draft", () => {
    expect(
      validateSubmission(
        submission({
          type: "draft",
          attachments: [
            attachmentEntry(null, { name: "cancelled.png", uploadStatus: "cancelled" }),
          ],
        }),
      ),
    ).toContain(
      "Attachment cancelled.png failed. Retry or replace it, or remove it before saving.",
    );
  });

  it("blocks publication submits once when a terminal upload failure is omitted by channel overrides", () => {
    for (const type of ["now", "schedule", "queue"] as const) {
      for (const uploadStatus of ["failed", "cancelled"] as const) {
        const failed = attachmentEntry(null, { name: "broken.png", uploadStatus });
        for (const channelAttachments of [[], [failed]]) {
          const errors = validateSubmission(
            submission({
              type,
              attachments: [failed],
              drafts: [draft("facebook", { attachments: channelAttachments })],
            }),
          );
          expect(
            errors.filter(
              (error) =>
                error ===
                "Attachment broken.png failed. Retry or replace it, or remove it before submitting.",
            ),
          ).toHaveLength(1);
          expect(errors).not.toContain(
            "Wait for 1 attachment(s) to finish starting their upload, or remove them.",
          );
        }
      }
    }
  });

  it("still reports truly starting uploads as starting", () => {
    expect(
      validateSubmission(
        submission({
          type: "draft",
          attachments: [attachmentEntry(null, { name: "starting.png", uploadStatus: "creating" })],
        }),
      ),
    ).toContain("Wait for 1 attachment(s) to finish starting their upload, or remove them.");
  });

  it("rejects media when the destination accepts no asset types", () => {
    const textOnly = draft("facebook", {
      attachments: [attachmentEntry("first")],
      capability: capability("facebook", { asset_types: [] }),
    });
    expect(validateSubmission(submission({ drafts: [textOnly] }))).toContain(
      "facebook: this channel does not accept media attachments.",
    );
  });

  it("rejects a publish=false destination before submit", () => {
    const unavailable = draft("facebook", {
      capability: capability("facebook", { publish: false }),
    });
    expect(validateSubmission(submission({ drafts: [unavailable] }))).toContain(
      "facebook: publishing is not available for this channel.",
    );
  });

  it("accepts publishable matching media", () => {
    const publishable = draft("facebook", {
      attachments: [attachmentEntry("first")],
      capability: capability("facebook", { asset_types: ["image"] }),
    });
    expect(validateSubmission(submission({ drafts: [publishable] }))).toEqual([]);
  });

  it("applies caption and media limits to each Channel", () => {
    const limited = draft("facebook", {
      content: "Too long",
      attachments: [attachmentEntry("a"), attachmentEntry("b", { assetStatus: "processing" })],
      capability: capability("facebook", {
        asset_types: ["image"],
        max_caption_length: 3,
        max_media_count: 1,
      }),
    });
    expect(validateSubmission(submission({ drafts: [limited] }))).toEqual([
      "facebook: text exceeds the 3-character limit for this platform.",
      "facebook: accepts at most 1 attachment(s) per post.",
      "facebook: cannot publish more than one attachment per post.",
      "facebook: wait for attachment b.png to finish processing before publishing.",
    ]);
  });
});

describe("per-Platform content rules", () => {
  const errorsFor = (...args: Parameters<typeof draft>) =>
    validateSubmission(submission({ drafts: [draft(...args)], sharedContent: "" }));

  it("rejects a caption or signature on a Story", () => {
    expect(errorsFor("instagram", { settings: { post_type: "story" } })).toEqual([
      "instagram: Stories do not accept a caption or signature. Clear this Channel's custom text and turn off its signature.",
    ]);
  });

  it.each<[Parameters<typeof draft>[0], ChannelDraft["settings"]]>([
    ["facebook", { link: "https://example.com" }],
    ["facebook", { post_type: "live" }],
    ["youtube", { post_type: "live" }],
    ["threads", { repost_id: "123" }],
    ["threads", { gif_attachment: { provider: "GIPHY", gif_id: "gif" } }],
    ["threads", { text_attachment: { plaintext: "Long text" } }],
  ])("lets %s publish hosted content without text or media", (provider, settings) => {
    expect(
      errorsFor(provider, {
        content: "",
        settings,
        capability: capability("youtube", { min_media_count: provider === "youtube" ? 1 : 0 }),
      }),
    ).toEqual([]);
  });

  it("holds a TikTok video caption to the direct-post limit", () => {
    const video = {
      content: "x".repeat(2_201),
      attachments: [attachmentEntry("clip", { assetType: "video" })],
    };
    expect(errorsFor("tiktok", video)).toEqual([
      "tiktok: text exceeds the 2200-character limit for this platform.",
    ]);
    expect(errorsFor("tiktok", { ...video, settings: { post_mode: "inbox" } })).toEqual([]);
  });
});

describe("queue validation errors", () => {
  const input = {
    copyCount: 0,
    ownerProfileId: "owner",
    profileNames: new Map([
      ["owner", "Owner Brand"],
      ["destination", "Destination Brand"],
    ]),
    queueSelected: true,
    selectedProfileIds: ["owner"],
    t: translate,
  };

  it("keeps no-queue and mismatch messages distinct", () => {
    expect(queueValidationError({ ...input, queueSelected: false })).toBe(
      "Choose a Queue before submitting.",
    );
    expect(queueValidationError({ ...input, selectedProfileIds: ["destination"] })).toBe(
      "Post owner Owner Brand does not match Queue/destination profile Destination Brand. Select Owner Brand as the only destination profile, or compose the post from Destination Brand.",
    );
  });

  it("accepts a matching owner, destination, and queue", () => {
    expect(queueValidationError(input)).toBeNull();
  });
});
