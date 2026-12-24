import { isSensitiveDiagnosticKey, sanitizeErrorText } from "./sanitize";
import { toWellFormed, truncate } from "./bounded-text";

export type ActivityLogDetailValue =
  | string
  | number
  | boolean
  | null
  | readonly ActivityLogDetailValue[]
  | ActivityLogDetails;

export interface ActivityLogDetails {
  readonly [key: string]: ActivityLogDetailValue | undefined;
}

const controlPattern = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const nulPattern = /\u0000/g;
const maxDetailDepth = 6;
const maxDetailEntries = 50;
const maxDetailNodes = 128;
const maxDetailString = 2_048;
const maxDetailsBytes = 2_048;
const detailMarkers = {
  circular: "[Circular]",
  truncated: "[Truncated]",
  redacted: "[REDACTED]",
  markerKey: "…",
  detailsTruncated: "details truncated",
  keysTruncated: "additional keys truncated",
} as const;
const textEncoder = new TextEncoder();

function isDetailString(value: ActivityLogDetailValue): value is string {
  return typeof value === "string";
}

function isDetailNumber(value: ActivityLogDetailValue): value is number {
  return typeof value === "number";
}

function isDetailBoolean(value: ActivityLogDetailValue): value is boolean {
  return typeof value === "boolean";
}

function isDetailArray(value: ActivityLogDetailValue): value is readonly ActivityLogDetailValue[] {
  return Array.isArray(value);
}

function sanitizeDetailString(value: string): string {
  return truncate(
    sanitizeErrorText(toWellFormed(value).replace(nulPattern, ""), maxDetailString),
    maxDetailString,
  );
}

function sanitizeDetailKey(key: string): string {
  const cleaned = truncate(
    toWellFormed(key).replace(controlPattern, "").replace(nulPattern, ""),
    128,
  );
  return cleaned === "" ? "key" : cleaned;
}

interface DetailSanitizeState {
  readonly seen: Set<object>;
  remainingNodes: number;
  truncated: boolean;
}

function consumeDetailNode(state: DetailSanitizeState): boolean {
  if (state.remainingNodes <= 0) {
    state.truncated = true;
    return false;
  }
  state.remainingNodes -= 1;
  return true;
}

function sanitizeDetailObject(
  value: ActivityLogDetails,
  depth: number,
  state: DetailSanitizeState,
): ActivityLogDetails {
  const output = new Map<string, ActivityLogDetailValue>();
  state.seen.add(value);
  try {
    let count = 0;
    for (const [rawKey, rawValue] of Object.entries(value)) {
      if (count >= maxDetailEntries) {
        output.set(detailMarkers.markerKey, detailMarkers.keysTruncated);
        break;
      }
      count += 1;
      if (rawValue === undefined) continue;
      if (!consumeDetailNode(state)) {
        output.set(detailMarkers.markerKey, detailMarkers.detailsTruncated);
        break;
      }
      const key = sanitizeDetailKey(rawKey);
      const sensitive = isSensitiveDiagnosticKey(rawKey) || isSensitiveDiagnosticKey(key);
      if (output.get(key) === detailMarkers.redacted) continue;
      output.set(
        key,
        sensitive ? detailMarkers.redacted : sanitizeDetailValue(rawValue, depth - 1, state),
      );
    }
  } finally {
    state.seen.delete(value);
  }
  return Object.fromEntries(output);
}

function sanitizeDetailValue(
  value: ActivityLogDetailValue | undefined,
  depth: number,
  state: DetailSanitizeState,
): ActivityLogDetailValue {
  if (state.truncated) return detailMarkers.truncated;
  if (value === null || value === undefined) return null;
  if (isDetailString(value)) return sanitizeDetailString(value);
  if (isDetailNumber(value)) return Number.isFinite(value) ? value : null;
  if (isDetailBoolean(value)) return value;
  if (isDetailArray(value)) {
    if (depth <= 0) return detailMarkers.truncated;
    if (state.seen.has(value)) return detailMarkers.circular;
    state.seen.add(value);
    try {
      const items: ActivityLogDetailValue[] = [];
      const limit = Math.min(value.length, maxDetailEntries);
      let exhausted = false;
      for (let index = 0; index < limit; index += 1) {
        if (!consumeDetailNode(state)) {
          items.push(detailMarkers.truncated);
          exhausted = true;
          break;
        }
        items.push(sanitizeDetailValue(value[index], depth - 1, state));
      }
      if (!exhausted && value.length > maxDetailEntries) {
        items.push(`[+${value.length - maxDetailEntries} items]`);
      }
      return items;
    } finally {
      state.seen.delete(value);
    }
  }
  if (depth <= 0) return detailMarkers.truncated;
  if (state.seen.has(value)) return detailMarkers.circular;
  return sanitizeDetailObject(value, depth, state);
}

function jsonStringBytes(value: string): number {
  return textEncoder.encode(JSON.stringify(value)).length;
}

function jsonbNumberBytes(value: number): number {
  const [mantissa = "", exponentText] = String(value).split("e");
  if (exponentText === undefined) return mantissa.length;
  const sign = mantissa.startsWith("-") ? 1 : 0;
  const digits = mantissa.replace("-", "").replace(".", "").length;
  const exponent = Number(exponentText);
  if (exponent < 0) return sign + 1 - exponent + digits;
  return sign + Math.max(digits, exponent + 1) + (digits > exponent + 1 ? 1 : 0);
}

export function activityLogDetailsBytes(value: ActivityLogDetailValue | undefined): number {
  if (value === null || value === undefined) return 4;
  if (isDetailString(value)) return jsonStringBytes(value);
  if (isDetailBoolean(value)) return value ? 4 : 5;
  if (isDetailNumber(value)) return jsonbNumberBytes(value);
  if (isDetailArray(value)) {
    let total = 2 + Math.max(0, value.length - 1) * 2;
    for (let index = 0; index < value.length; index += 1) {
      total += activityLogDetailsBytes(value[index]);
    }
    return total;
  }
  const entries = Object.entries(value).filter(([, item]) => item !== undefined);
  let total = 2 + Math.max(0, entries.length - 1) * 2;
  for (const [key, item] of entries) {
    if (item !== undefined) total += jsonStringBytes(key) + 2 + activityLogDetailsBytes(item);
  }
  return total;
}

function capDetailsBytes(details: ActivityLogDetails): ActivityLogDetails {
  if (activityLogDetailsBytes(details) <= maxDetailsBytes) return details;
  const keys = Object.keys(details).filter((key) => details[key] !== undefined);
  const markerEntry: readonly [string, ActivityLogDetailValue] = [
    detailMarkers.markerKey,
    detailMarkers.detailsTruncated,
  ];
  for (let count = keys.length - 1; count >= 0; count -= 1) {
    const entries: Array<readonly [string, ActivityLogDetailValue]> = [markerEntry];
    for (const key of keys.slice(0, count)) {
      const value = details[key];
      if (value !== undefined) entries.push([key, value]);
    }
    const candidate = Object.fromEntries(entries);
    if (activityLogDetailsBytes(candidate) <= maxDetailsBytes) return candidate;
  }
  return { [detailMarkers.markerKey]: detailMarkers.detailsTruncated };
}

export function sanitizeActivityLogDetails(
  details: ActivityLogDetails | undefined,
): ActivityLogDetails {
  const state: DetailSanitizeState = {
    seen: new Set<object>(),
    remainingNodes: maxDetailNodes,
    truncated: false,
  };
  const sanitized = sanitizeDetailObject(details ?? {}, maxDetailDepth, state);
  const marked =
    state.truncated && sanitized[detailMarkers.markerKey] === undefined
      ? { ...sanitized, [detailMarkers.markerKey]: detailMarkers.detailsTruncated }
      : sanitized;
  return capDetailsBytes(marked);
}
