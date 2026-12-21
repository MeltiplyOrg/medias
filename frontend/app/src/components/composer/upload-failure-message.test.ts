import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { ApiError } from "@/lib/api-error";

import { decodeUploadFailure, uploadFailureMessage } from "./upload-failure-message";

function file(name: string, size: number, type: string) {
  return { name, size, type };
}

describe("upload failure messages", () => {
  it("explains an empty file without exposing internals", () => {
    expect(
      uploadFailureMessage(
        { code: "validation_error", status: 400 },
        file("empty.png", 0, "image/png"),
        "en",
      ),
    ).toBe("This file is empty. Choose a non-empty image or video, then retry.");
  });

  it("explains an unsupported type", () => {
    expect(
      uploadFailureMessage(
        { code: "unsupported_media_type", status: 415 },
        file("notes.txt", 12, "text/plain"),
        "en",
      ),
    ).toBe(
      "This file type is not supported. Use JPEG, PNG, WebP, or MP4/H.264 with AAC or no audio, then retry.",
    );
  });

  it("recognizes typed validation details for an unsupported asset type", () => {
    expect(
      uploadFailureMessage(
        {
          code: "validation_error",
          details: [{ code: "invalid_value", field: "asset_type", message: "invalid" }],
          status: 400,
        },
        file("notes.txt", 12, "text/plain"),
        "en",
      ),
    ).toBe(
      "This file type is not supported. Use JPEG, PNG, WebP, or MP4/H.264 with AAC or no audio, then retry.",
    );
  });

  it("explains an interrupted direct upload as a connection problem", () => {
    expect(
      uploadFailureMessage(
        { _tag: "DirectUploadError", status: null },
        file("clip.mp4", 12, "video/mp4"),
        "en",
      ),
    ).toBe("The upload was interrupted. Check your connection, then retry.");
  });

  it("decodes storage quota details from an ApiError", () => {
    const error = new ApiError(new Response(null, { status: 403 }), {
      error: {
        code: "storage_limit_reached",
        details: [
          {
            actual: 2048,
            code: "storage_limit_reached",
            limit: 1024,
            message: "database detail",
          },
        ],
        message: "storage limit database message",
        request_id: "request-1",
        retryable: false,
      },
    });

    const decoded = Option.getOrNull(decodeUploadFailure(error));

    expect(decoded).toMatchObject({
      details: [{ actual: 2048, limit: 1024 }],
      message: "storage limit database message",
    });
    expect(uploadFailureMessage(decoded, file("cover.png", 12, "image/png"), "en")).toBe(
      "Storage limit reached (2,048/1,024 bytes). Remove media or upgrade your plan.",
    );
  });

  it("uses the designed actionable fallback for unmapped failures", () => {
    expect(
      uploadFailureMessage(
        { code: "dependency_unavailable", status: 503 },
        file("cover.png", 12, "image/png"),
        "en",
      ),
    ).toBe("Upload failed. Retry or remove this attachment.");
  });
});
