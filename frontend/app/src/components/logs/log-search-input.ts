import { isPlatform } from "@medias/domain";

import type {
  ActivityLogCategory,
  ActivityLogPlatform,
  ActivityLogSource,
  ActivityLogStatus,
} from "@/types";
import { commaList } from "./log-filter-params";
import { LOG_CATEGORIES, LOG_SOURCES, LOG_STATUSES } from "./log-filter-types";

export interface ParsedLogSearchInput {
  text: string;
  invalid: string[];
  brand?: string;
  channel?: string;
  apiKey?: string;
  statuses?: ActivityLogStatus[];
  platforms?: ActivityLogPlatform[];
  categories?: ActivityLogCategory[];
  sources?: ActivityLogSource[];
  httpStatus?: string;
  route?: string;
  action?: string;
  errorCode?: string;
  traceId?: string;
}

type TokenHandler = (value: string, canReadAudit: boolean) => Partial<ParsedLogSearchInput> | null;

const HTTP_STATUS_PATTERN = /^(?:[1-5]\d{2}|[2-5]xx)$/;
const ACTION_PATTERN = /^[A-Za-z0-9_.:-]+$/;
const TRACE_ID_PATTERN = /^\S{8,128}$/;

function isTraceId(value: string): boolean {
  if (!TRACE_ID_PATTERN.test(value)) return false;
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f) return false;
  }
  return true;
}

function parseStatusToken(value: string): Partial<ParsedLogSearchInput> | null {
  const statuses = commaList([value.toLowerCase()], LOG_STATUSES);
  return statuses.length > 0 ? { statuses } : null;
}

function parsePlatformToken(value: string): Partial<ParsedLogSearchInput> | null {
  const platforms = value
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry): entry is ActivityLogPlatform => isPlatform(entry));
  return platforms.length > 0 ? { platforms: [...new Set(platforms)] } : null;
}

function parseCategoryToken(
  value: string,
  canReadAudit: boolean,
): Partial<ParsedLogSearchInput> | null {
  const categories = commaList([value.toLowerCase()], LOG_CATEGORIES).filter(
    (category) => canReadAudit || category !== "audit",
  );
  return categories.length > 0 ? { categories } : null;
}

function parseSourceToken(value: string): Partial<ParsedLogSearchInput> | null {
  const sources = commaList([value.toLowerCase()], LOG_SOURCES);
  return sources.length > 0 ? { sources } : null;
}

function textValue(
  maxLength: number,
  key: "route" | "action" | "errorCode" | "brand" | "channel" | "apiKey",
) {
  return (value: string): Partial<ParsedLogSearchInput> | null =>
    value.length <= maxLength ? { [key]: value } : null;
}

const TOKEN_HANDLERS = {
  status: (value) => parseStatusToken(value),
  platform: (value) => parsePlatformToken(value),
  category: parseCategoryToken,
  source: (value) => parseSourceToken(value),
  http: (value) => (HTTP_STATUS_PATTERN.test(value) ? { httpStatus: value } : null),
  trace: (value) => (isTraceId(value) ? { traceId: value } : null),
  route: (value) => (value.startsWith("/") && value.length <= 160 ? { route: value } : null),
  action: (value) => (value.length <= 100 && ACTION_PATTERN.test(value) ? { action: value } : null),
  error: textValue(96, "errorCode"),
  brand: textValue(100, "brand"),
  channel: textValue(100, "channel"),
  key: textValue(100, "apiKey"),
} satisfies Record<string, TokenHandler>;

type TokenKey = keyof typeof TOKEN_HANDLERS;

function isTokenKey(key: string): key is TokenKey {
  return Object.hasOwn(TOKEN_HANDLERS, key);
}

function tokenizeSearchInput(input: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quoted = false;
  for (const character of input) {
    if (character === '"') {
      quoted = !quoted;
      continue;
    }
    if (!quoted && /\s/.test(character)) {
      if (current) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += character;
  }
  if (current) tokens.push(current);
  return tokens;
}

function parseSearchToken(
  token: string,
  result: ParsedLogSearchInput,
  canReadAudit: boolean,
): "leftover" | "invalid" | "applied" {
  const colon = token.indexOf(":");
  if (colon <= 0) return "leftover";
  const key = token.slice(0, colon).trim().toLowerCase();
  const value = token.slice(colon + 1).trim();
  if (!value) return "leftover";
  if (!isTokenKey(key)) return "leftover";
  const applied = TOKEN_HANDLERS[key](value, canReadAudit);
  if (!applied) return "invalid";
  Object.assign(result, applied);
  return "applied";
}

export function parseLogSearchInput(
  input: string,
  options: { canReadAudit?: boolean } = {},
): ParsedLogSearchInput {
  const canReadAudit = options.canReadAudit !== false;
  const result: ParsedLogSearchInput = { text: "", invalid: [] };
  const text: string[] = [];
  for (const token of tokenizeSearchInput(input)) {
    const outcome = parseSearchToken(token, result, canReadAudit);
    if (outcome === "leftover") text.push(token);
    else if (outcome === "invalid") result.invalid.push(token);
  }
  result.text = text.join(" ");
  return result;
}
