export const authRefreshRequestEvent = "meltiply:auth-refresh-request";
export const authSessionRefreshedEvent = "meltiply:auth-session-refreshed";
export const runtimeStatusEvent = "meltiply:runtime-status";

const runtimeStatusKinds = new Set([
  "active-organization",
  "auth-expired",
  "maintenance",
  "offline",
  "recoverable",
]);

export interface RuntimeStatusDetail {
  kind: "active-organization" | "auth-expired" | "maintenance" | "offline" | "recoverable";
  message: string;
  requestId?: string | null;
}

function isRuntimeStatusDetail(value: unknown): value is RuntimeStatusDetail {
  if (!value || typeof value !== "object" || !("kind" in value) || !("message" in value)) {
    return false;
  }
  return (
    typeof value.kind === "string" &&
    runtimeStatusKinds.has(value.kind) &&
    typeof value.message === "string" &&
    (!("requestId" in value) ||
      value.requestId === undefined ||
      value.requestId === null ||
      typeof value.requestId === "string")
  );
}

export function runtimeStatusDetailFrom(event: Event): RuntimeStatusDetail | null {
  return event instanceof CustomEvent && isRuntimeStatusDetail(event.detail) ? event.detail : null;
}

export function dispatchRuntimeStatus(detail: RuntimeStatusDetail | null) {
  window.dispatchEvent(new CustomEvent(runtimeStatusEvent, { detail }));
}
