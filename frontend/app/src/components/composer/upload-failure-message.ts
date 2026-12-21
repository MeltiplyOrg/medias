import { Schema } from "effect";
import { apiErrorCode, userFacingErrorMessage } from "@/lib/frontend-errors";
import { translate, type Language } from "@/lib/i18n";

const uploadFailureSchema = Schema.Struct({
  _tag: Schema.optional(Schema.String),
  code: Schema.optional(Schema.String),
  details: Schema.optional(
    Schema.Array(
      Schema.Struct({
        actual: Schema.optional(Schema.Number),
        code: Schema.optional(Schema.String),
        constraint: Schema.optional(Schema.String),
        field: Schema.optional(Schema.NullOr(Schema.String)),
        limit: Schema.optional(Schema.Number),
        message: Schema.optional(Schema.String),
      }),
    ),
  ),
  message: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  status: Schema.optional(Schema.NullOr(Schema.Number)),
});

export type UploadFailure = typeof uploadFailureSchema.Type;
export const decodeUploadFailure = Schema.decodeUnknownOption(uploadFailureSchema);

function detailFields(error: UploadFailure): Set<string> {
  return new Set(
    error.details?.flatMap((detail) => {
      const field = detail.field ?? undefined;
      return field === undefined ? [] : [field];
    }) ?? [],
  );
}

function isDirectInterruption(error: UploadFailure): boolean {
  return (
    (error._tag === "DirectUploadError" && (error.status ?? null) === null) ||
    error.name === "TypeError"
  );
}

export function uploadFailureMessage(
  error: UploadFailure | null,
  file: Pick<File, "name" | "size" | "type">,
  language: Language,
): string {
  if (file.size === 0) {
    return translate(
      language,
      "This file is empty. Choose a non-empty image or video, then retry.",
    );
  }

  const code = error === null ? undefined : apiErrorCode(error);
  const status = error?.status ?? null;
  const fields = error === null ? new Set<string>() : detailFields(error);
  if (
    code === "unsupported_media_type" ||
    status === 415 ||
    fields.has("asset_type") ||
    fields.has("content_type")
  ) {
    return translate(
      language,
      "This file type is not supported. Use JPEG, PNG, WebP, or MP4/H.264 with AAC or no audio, then retry.",
    );
  }
  if (code === "payload_too_large" || status === 413) {
    return translate(language, "This file is too large to upload. Choose a smaller file.");
  }
  if (error !== null && isDirectInterruption(error)) {
    return translate(language, "The upload was interrupted. Check your connection, then retry.");
  }

  const publicMessage = userFacingErrorMessage(error, language);
  return publicMessage === translate(language, "An error has occurred.")
    ? translate(language, "Upload failed. Retry or remove this attachment.")
    : publicMessage;
}
