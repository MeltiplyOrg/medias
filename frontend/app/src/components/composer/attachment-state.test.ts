import { describe, expect, it } from "vite-plus/test";
import type { Asset } from "@/types";
import {
  assetIdsOf,
  attachmentPhase,
  movedAttachment,
  restoredAttachmentRows,
  selectedAttachments,
  selectionPositions,
  toggledSelection,
  withAssetUpdate,
  withReplacementAsset,
  withoutSelectedAsset,
} from "./attachment-state";
import { attachmentEntry, translate } from "./composer-test-fixtures";

const rows = [attachmentEntry("first"), attachmentEntry("second"), attachmentEntry(null)];

describe("attachment phase", () => {
  it("reports an upload failure ahead of the processing status", () => {
    const failed = attachmentEntry("first", { uploadStatus: "failed", assetStatus: "processing" });
    expect(attachmentPhase(failed, translate)).toEqual({
      failed: true,
      label: "Failed",
      message: "Upload failed. Retry or remove this attachment.",
      ready: false,
    });
  });

  it("asks for the same local file when a restored upload cannot continue by itself", () => {
    const interrupted = attachmentEntry("first", {
      assetStatus: "pending_upload",
      hasLocalFile: false,
      task: null,
      uploadStatus: null,
    });
    expect(attachmentPhase(interrupted, translate)).toEqual({
      failed: true,
      label: "Failed",
      message: "Select the same local file again to resume this upload, or remove it.",
      ready: false,
    });
  });

  it("guides reconnection while an upload is offline", () => {
    const offline = attachmentEntry("first", { uploadStatus: "offline" });
    expect(attachmentPhase(offline, translate)).toEqual({
      failed: false,
      label: "Offline",
      message:
        "Connection lost. The upload resumes when you are back online; you can also pause or remove it.",
      ready: false,
    });
  });

  it("maps corrupt processing failures to an actionable public cause", () => {
    const failed = attachmentEntry("first", {
      assetStatus: "failed",
      failureCode: "corrupt_media",
      failureMessage: "inspection metadata: /tmp/input.mov decode failed",
      uploadStatus: "complete",
    });
    expect(attachmentPhase(failed, translate).message).toBe(
      "This image appears corrupt or incomplete. Export it again, then replace or remove this attachment.",
    );
  });

  it("names unsupported processing failures without internals", () => {
    const failed = attachmentEntry("first", {
      assetStatus: "failed",
      assetType: "video",
      failureCode: "unsupported_media",
      failureMessage: "unsupported media type",
      uploadStatus: "complete",
    });
    expect(attachmentPhase(failed, translate).message).toBe(
      "This file type is not supported. Use JPEG, PNG, WebP, or MP4/H.264 with AAC or no audio, then replace or remove this attachment.",
    );
  });

  it("does not expose processing internals without a typed public cause", () => {
    const failed = attachmentEntry("first", {
      assetStatus: "failed",
      failureMessage: "inspection metadata: /tmp/input.mov decode failed",
      uploadStatus: "complete",
    });
    expect(attachmentPhase(failed, translate).message).toBe(
      "This image could not be processed. Export it again, then replace or remove this attachment.",
    );
  });

  it("is ready only once processing has finished", () => {
    const processing = attachmentEntry("first", { assetStatus: "processing" });
    expect(attachmentPhase(processing, translate).ready).toBe(false);
    expect(attachmentPhase(attachmentEntry("first"), translate).ready).toBe(true);
  });

  it("restores an interrupted local upload as needing reselection", () => {
    const restored = restoredAttachmentRows(
      [],
      [
        {
          assetId: null,
          assetStatus: "pending_upload" as const,
          assetType: "video" as const,
          mimeType: "video/mp4",
          name: "clip.mp4",
          percent: 42,
        },
      ],
      new Set(),
    );
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({
      assetId: null,
      assetStatus: "pending_upload",
      hasLocalFile: false,
      percent: 42,
    });
    expect(attachmentPhase(restored[0], translate).message).toBe(
      "Select the same local file again to resume this upload, or remove it.",
    );
  });
});

describe("attachment order and Channel selections", () => {
  it("inherits every attachment until a Channel selects its own", () => {
    expect(selectedAttachments(rows, undefined)).toBe(rows);
    expect(assetIdsOf(selectedAttachments(rows, ["second", "missing"]))).toEqual(["second"]);
    expect(selectedAttachments(rows, [])).toEqual([]);
  });

  it("toggles a selection while keeping the Post's attachment order", () => {
    const removed = toggledSelection({}, rows, "channel", "first");
    expect(removed.channel).toEqual(["second"]);
    expect(toggledSelection(removed, rows, "channel", "first").channel).toEqual([
      "first",
      "second",
    ]);
  });

  it("puts a replacement where the replaced asset was selected", () => {
    const selections = { a: ["first", "second"], b: ["second"] };
    const positions = selectionPositions(selections, "first");
    expect(positions).toEqual([["a", 0]]);
    const detached = withoutSelectedAsset(selections, "first");
    expect(withReplacementAsset(detached, positions, "next")).toEqual({
      a: ["next", "second"],
      b: ["second"],
    });
    expect(withoutSelectedAsset(selections, "missing")).toBe(selections);
  });

  it("ignores a move past either end", () => {
    expect(movedAttachment(rows, 0, -1)).toBe(rows);
    expect(assetIdsOf(movedAttachment(rows, 0, 1))).toEqual(["second", "first"]);
  });

  it("keeps the picked filename extension after an asset update arrives", () => {
    const asset: Asset = {
      id: "first",
      org_id: "00000000-0000-4000-8000-000000000001",
      brand_profile_id: "00000000-0000-4000-8000-000000000002",
      uploaded_by: null,
      asset_type: "video",
      title: "clip",
      status: "processing",
      file_size: 12,
      mime_type: "video/mp4",
      width: null,
      height: null,
      duration_sec: null,
      thumbnail_url: null,
      download_url: null,
      failure: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };
    const local = attachmentEntry("first", {
      assetType: "video",
      mimeType: "video/mp4",
      name: "clip.mp4",
    });
    expect(withAssetUpdate([local], asset)[0]).toMatchObject({ name: "clip.mp4" });
  });

  it("restores saved rows without reviving removed assets or dropping local uploads", () => {
    const saved = ["first", "gone"].map((assetId) => ({
      assetId,
      assetType: "image" as const,
      mimeType: "image/png",
      name: assetId,
    }));
    const restored = restoredAttachmentRows([attachmentEntry(null)], saved, new Set(["gone"]));
    expect(restored.map((row) => row.key)).toEqual(["restored-first", "key-null"]);
  });

  it("restores a pre-create interrupted upload as needing reselection", () => {
    const restored = restoredAttachmentRows(
      [],
      [
        {
          assetId: null,
          assetType: "video" as const,
          mimeType: "video/mp4",
          name: "clip.mp4",
          percent: 42,
        },
      ],
      new Set(),
    );
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({
      assetId: null,
      assetStatus: null,
      hasLocalFile: false,
      percent: 42,
    });
    expect(attachmentPhase(restored[0], translate).message).toBe(
      "Select the same local file again to resume this upload, or remove it.",
    );
  });
});
