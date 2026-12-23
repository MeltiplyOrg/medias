import { errorMessage } from "@medias/domain";
import { elapsedMilliseconds } from "@medias/observability";
import { Cause, Effect, Exit } from "effect";

import { automationErrorFields, recordActivitySpan } from "./activity-logs";
import { RetryableJobError, TerminalJobError } from "./effect/job-errors";
import { inspectMedia, MediaInspectionError } from "./media-inspector";

interface InspectAsset {
  readonly brand_profile_id: string;
  readonly id: string;
  readonly org_id: string;
}

interface InspectSource {
  readonly bytes: number;
  readonly contentType: string;
  readonly key: string;
}

interface InspectProfile {
  readonly allowed_content_types: readonly string[];
  readonly max_long_edge: number;
}

interface InspectedMedia {
  readonly contentType: string;
  readonly durationSeconds: number | null;
  readonly height: number;
  readonly width: number;
}

interface InspectFailure {
  readonly code: string;
  readonly contentType: string;
  readonly height?: number;
  readonly message: string;
  readonly rejectionReason: string;
  readonly retryable: boolean | null;
  readonly width?: number;
}

function failureDetails(source: InspectSource, input: InspectFailure) {
  return {
    bytes: source.bytes,
    content_type: input.contentType,
    rejection_reason: input.rejectionReason,
    ...(input.height === undefined ? {} : { height: input.height }),
    ...(input.width === undefined ? {} : { width: input.width }),
  };
}

function recordInspectFailure(
  asset: InspectAsset,
  source: InspectSource,
  startedAt: number,
  input: InspectFailure,
): Effect.Effect<void> {
  return recordActivitySpan({
    action: "asset.inspect",
    assetId: asset.id,
    brandProfileId: asset.brand_profile_id,
    category: "media",
    details: failureDetails(source, input),
    durationMs: elapsedMilliseconds(startedAt),
    errorCode: input.code,
    errorMessage: input.message,
    orgId: asset.org_id,
    retryable: input.retryable,
    status: input.retryable === true ? "retrying" : "failed",
  });
}

function recordInspectSuccess(
  asset: InspectAsset,
  source: InspectSource,
  startedAt: number,
  inspected: InspectedMedia,
): Effect.Effect<void> {
  return recordActivitySpan({
    action: "asset.inspect",
    assetId: asset.id,
    brandProfileId: asset.brand_profile_id,
    category: "media",
    details: {
      bytes: source.bytes,
      content_type: inspected.contentType,
      height: inspected.height,
      width: inspected.width,
    },
    durationMs: elapsedMilliseconds(startedAt),
    orgId: asset.org_id,
    status: "succeeded",
  });
}

function terminalInspectionFailure(
  asset: InspectAsset,
  source: InspectSource,
  startedAt: number,
  code: string,
  message: string,
  inspected: InspectedMedia,
): Effect.Effect<never, TerminalJobError> {
  return recordInspectFailure(asset, source, startedAt, {
    code,
    contentType: inspected.contentType,
    height: inspected.height,
    message,
    rejectionReason: code,
    retryable: false,
    width: inspected.width,
  }).pipe(Effect.andThen(Effect.fail(new TerminalJobError({ code, message }))));
}

export function inspectRecordedMedia(
  asset: InspectAsset,
  source: InspectSource,
  profile: InspectProfile,
  readRange: (key: string, offset: number, maximumBytes: number) => Promise<Uint8Array | null>,
  startedAt: number,
): Effect.Effect<InspectedMedia, RetryableJobError | TerminalJobError> {
  return Effect.gen(function* () {
    const inspection = yield* Effect.tryPromise({
      catch: (cause) => {
        if (cause instanceof MediaInspectionError) {
          return new TerminalJobError({ code: cause.code, message: cause.message });
        }
        return new RetryableJobError({
          cause: "media_inspection_failed",
          message: errorMessage(cause, "The uploaded media could not be inspected."),
        });
      },
      try: () =>
        inspectMedia(
          (offset, maximumBytes) => readRange(source.key, offset, maximumBytes),
          source.bytes,
          source.contentType,
        ),
    }).pipe(Effect.exit);
    if (Exit.isFailure(inspection)) {
      const failure = Cause.squash(inspection.cause);
      const fields = automationErrorFields(failure);
      const code = fields.errorCode ?? "media_inspection_failed";
      yield* recordInspectFailure(asset, source, startedAt, {
        code,
        contentType: source.contentType,
        message: fields.errorMessage ?? "The uploaded media could not be inspected.",
        rejectionReason: code,
        retryable: fields.retryable,
      });
      return yield* Effect.failCause(inspection.cause);
    }
    const inspected = inspection.value;
    if (!profile.allowed_content_types.includes(inspected.contentType)) {
      return yield* terminalInspectionFailure(
        asset,
        source,
        startedAt,
        "unsupported_media",
        `The uploaded ${inspected.contentType} file is not accepted as publish-ready media. Convert it before uploading.`,
        inspected,
      );
    }
    if (Math.max(inspected.width, inspected.height) > profile.max_long_edge) {
      return yield* terminalInspectionFailure(
        asset,
        source,
        startedAt,
        "media_dimensions_exceeded",
        `The uploaded media is ${inspected.width}×${inspected.height}; resize it to a long edge of at most ${profile.max_long_edge} pixels before uploading.`,
        inspected,
      );
    }
    yield* recordInspectSuccess(asset, source, startedAt, inspected);
    return inspected;
  });
}
