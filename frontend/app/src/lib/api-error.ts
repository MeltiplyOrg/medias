import type { components } from "@meltiply/contracts/schema";

import { reportFrontendApiError } from "./frontend-telemetry";

const unknownErrorCode = "unknown_error";

type ErrorEnvelope = components["schemas"]["ErrorEnvelope"];
type ErrorDetail = components["schemas"]["ErrorDetail"];

export class ApiError extends Error {
  readonly _tag = "ApiError";
  readonly code: string;
  readonly details: ErrorDetail[];
  readonly requestId: string | null;
  readonly retryAfterSeconds: number | null;
  readonly retryable: boolean;
  readonly status: number;

  constructor(response: Response, envelope: ErrorEnvelope | null) {
    const message =
      envelope?.error.message ?? `Request failed with status ${response.status || "unknown"}`;

    super(message);
    this.name = "ApiError";
    this.code = envelope?.error.code ?? unknownErrorCode;
    this.details = envelope?.error.details ?? [];
    this.requestId = envelope?.error.request_id ?? response.headers.get("x-request-id");
    this.retryAfterSeconds = parseRetryAfter(response.headers.get("retry-after"));
    this.retryable = envelope?.error.retryable ?? response.status >= 500;
    this.status = response.status;
    reportFrontendApiError({
      code: this.code,
      requestId: this.requestId,
      retryable: this.retryable,
      status: this.status,
    });
  }
}

export function isErrorEnvelope(value: unknown): value is ErrorEnvelope {
  if (!value || typeof value !== "object" || !("error" in value)) {
    return false;
  }

  const error = value.error;
  if (!error || typeof error !== "object") {
    return false;
  }

  return (
    "code" in error &&
    typeof error.code === "string" &&
    "message" in error &&
    typeof error.message === "string" &&
    "request_id" in error &&
    typeof error.request_id === "string" &&
    "retryable" in error &&
    typeof error.retryable === "boolean" &&
    "details" in error &&
    Array.isArray(error.details)
  );
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;

  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds;
  }

  const retryAt = Date.parse(value);
  if (Number.isNaN(retryAt)) return null;
  return Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
}
