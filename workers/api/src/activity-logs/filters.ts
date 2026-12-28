import type {
  LogsFilters,
  LogsKeysetCursor,
  LogsTailCursor,
  LogsSort,
  SqlParameter,
  WhereState,
} from "./types";

export function createWhere(): WhereState {
  return { clauses: [], values: [] };
}

export function parameter(where: WhereState, value: SqlParameter): string {
  where.values.push(value);
  return `$${where.values.length}`;
}

export function addClause(where: WhereState, clause: string): void {
  where.clauses.push(clause);
}

const RAW_FILTER_KEYS = [
  "platform_account_id",
  "api_key_id",
  "source",
  "service",
  "http_method",
  "http_status",
  "route",
  "action",
  "error_code",
  "trace_id",
  "request_id",
  "post_id",
  "distribution_id",
  "asset_id",
  "min_duration_ms",
  "q",
] as const;

export function hasFineGrainedFilter(filters: LogsFilters): boolean {
  return RAW_FILTER_KEYS.some((key) => filters[key] !== undefined);
}

function addRawCategoryFilters(where: WhereState, filters: LogsFilters): void {
  if (!filters.auditRead) addClause(where, "l.category <> 'audit'");
  if (filters.category !== undefined) {
    addClause(where, `l.category = ANY(${parameter(where, filters.category)}::text[])`);
  }
  if (filters.exclude_category !== undefined) {
    addClause(
      where,
      `NOT (l.category = ANY(${parameter(where, filters.exclude_category)}::text[]))`,
    );
  }
}

function addRawStatusFilters(where: WhereState, filters: LogsFilters): void {
  if (filters.status !== undefined) {
    addClause(where, `l.status = ANY(${parameter(where, filters.status)}::text[])`);
  }
  if (filters.exclude_status !== undefined) {
    addClause(where, `NOT (l.status = ANY(${parameter(where, filters.exclude_status)}::text[]))`);
  }
  if (filters.has_error === true) addClause(where, "l.status = 'failed'");
  if (filters.has_error === false) addClause(where, "l.status <> 'failed'");
}

function addRawPlatformFilters(where: WhereState, filters: LogsFilters): void {
  if (filters.platform !== undefined) {
    addClause(
      where,
      `coalesce(l.platform, '') = ANY(${parameter(where, filters.platform)}::text[])`,
    );
  }
  if (filters.exclude_platform !== undefined) {
    addClause(
      where,
      `NOT (coalesce(l.platform, '') = ANY(${parameter(where, filters.exclude_platform)}::text[]))`,
    );
  }
}

function addRawHttpFilters(where: WhereState, filters: LogsFilters): void {
  if (filters.http_method !== undefined) {
    addClause(where, `l.http_method = ${parameter(where, filters.http_method)}::text`);
  }
  if (filters.http_status === undefined) return;
  if (filters.http_status.endsWith("xx")) {
    const base = Number(filters.http_status[0]) * 100;
    addClause(
      where,
      `l.http_status BETWEEN ${parameter(where, base)}::int AND ${parameter(where, base + 99)}::int`,
    );
    return;
  }
  addClause(where, `l.http_status = ${parameter(where, Number(filters.http_status))}::int`);
}

function addRawDimensionFilters(where: WhereState, filters: LogsFilters): void {
  if (filters.platform_account_id !== undefined) {
    addClause(
      where,
      `l.platform_account_id = ${parameter(where, filters.platform_account_id)}::uuid`,
    );
  }
  if (filters.api_key_id !== undefined) {
    addClause(where, `l.api_key_id = ${parameter(where, filters.api_key_id)}::uuid`);
  }
  if (filters.source !== undefined) {
    addClause(where, `l.source = ANY(${parameter(where, filters.source)}::text[])`);
  }
  if (filters.service !== undefined) {
    addClause(where, `l.service = ANY(${parameter(where, filters.service)}::text[])`);
  }
}

function addRawReferenceFilters(where: WhereState, filters: LogsFilters): void {
  if (filters.brandProfileId !== undefined) {
    addClause(where, `l.brand_profile_id = ${parameter(where, filters.brandProfileId)}::uuid`);
  }
  if (filters.error_code !== undefined) {
    addClause(where, `l.error_code = ${parameter(where, filters.error_code)}::text`);
  }
  if (filters.trace_id !== undefined) {
    addClause(where, `l.trace_id = ${parameter(where, filters.trace_id)}::text`);
  }
  if (filters.request_id !== undefined) {
    addClause(where, `l.request_id = ${parameter(where, filters.request_id)}::text`);
  }
  if (filters.post_id !== undefined) {
    addClause(where, `l.post_id = ${parameter(where, filters.post_id)}::uuid`);
  }
  if (filters.distribution_id !== undefined) {
    addClause(where, `l.distribution_id = ${parameter(where, filters.distribution_id)}::uuid`);
  }
  if (filters.asset_id !== undefined) {
    addClause(where, `l.asset_id = ${parameter(where, filters.asset_id)}::uuid`);
  }
  if (filters.min_duration_ms !== undefined) {
    addClause(where, `l.duration_ms >= ${parameter(where, filters.min_duration_ms)}::int`);
  }
}

function addRawActionFilters(where: WhereState, filters: LogsFilters): void {
  if (filters.route !== undefined) {
    addClause(
      where,
      `l.route IS NOT NULL AND starts_with(l.route, ${parameter(where, filters.route)})`,
    );
  }
  if (filters.action !== undefined) {
    addClause(
      where,
      `l.action IS NOT NULL AND starts_with(l.action, ${parameter(where, filters.action)})`,
    );
  }
}

function addRawSearchFilter(where: WhereState, filters: LogsFilters): void {
  if (filters.q === undefined) return;
  const needle = parameter(where, filters.q);
  addClause(
    where,
    `(strpos(lower(l.action), lower(${needle})) > 0
      OR strpos(lower(coalesce(l.route, '')), lower(${needle})) > 0
      OR strpos(lower(coalesce(l.summary, '')), lower(${needle})) > 0
      OR strpos(lower(coalesce(l.error_code, '')), lower(${needle})) > 0
      OR strpos(lower(coalesce(l.error_message, '')), lower(${needle})) > 0
      OR strpos(lower(l.trace_id), lower(${needle})) > 0
      OR strpos(lower(coalesce(l.request_id, '')), lower(${needle})) > 0)`,
  );
}

export function addRawFilters(
  where: WhereState,
  filters: LogsFilters,
  organizationId: string,
): void {
  addClause(where, `l.org_id = ${parameter(where, organizationId)}::uuid`);
  addRawCategoryFilters(where, filters);
  addRawStatusFilters(where, filters);
  addRawPlatformFilters(where, filters);
  addRawDimensionFilters(where, filters);
  addRawHttpFilters(where, filters);
  addRawReferenceFilters(where, filters);
  addRawActionFilters(where, filters);
  addRawSearchFilter(where, filters);
}

export function addRawTimeRange(where: WhereState, from: Date | string, to: Date | string): void {
  addClause(
    where,
    `l.occurred_at >= ${parameter(where, from)}::timestamptz AND l.occurred_at < ${parameter(where, to)}::timestamptz`,
  );
}

function addRollupCategoryFilters(where: WhereState, filters: LogsFilters): void {
  if (!filters.auditRead) addClause(where, "r.category <> 'audit'");
  if (filters.category !== undefined) {
    addClause(where, `r.category = ANY(${parameter(where, filters.category)}::text[])`);
  }
  if (filters.exclude_category !== undefined) {
    addClause(
      where,
      `NOT (r.category = ANY(${parameter(where, filters.exclude_category)}::text[]))`,
    );
  }
}

function addRollupStatusFilters(where: WhereState, filters: LogsFilters): void {
  if (filters.status !== undefined) {
    addClause(where, `r.status = ANY(${parameter(where, filters.status)}::text[])`);
  }
  if (filters.exclude_status !== undefined) {
    addClause(where, `NOT (r.status = ANY(${parameter(where, filters.exclude_status)}::text[]))`);
  }
  if (filters.has_error === true) addClause(where, "r.status = 'failed'");
  if (filters.has_error === false) addClause(where, "r.status <> 'failed'");
}

function addRollupPlatformFilters(where: WhereState, filters: LogsFilters): void {
  if (filters.platform !== undefined) {
    addClause(where, `r.platform_key = ANY(${parameter(where, filters.platform)}::text[])`);
  }
  if (filters.exclude_platform !== undefined) {
    addClause(
      where,
      `NOT (r.platform_key = ANY(${parameter(where, filters.exclude_platform)}::text[]))`,
    );
  }
}

export function addRollupFilters(
  where: WhereState,
  filters: LogsFilters,
  organizationId: string,
): void {
  addClause(where, `r.org_id = ${parameter(where, organizationId)}::uuid`);
  addRollupCategoryFilters(where, filters);
  addRollupStatusFilters(where, filters);
  addRollupPlatformFilters(where, filters);
  if (filters.brandProfileId !== undefined) {
    addClause(where, `r.brand_profile_key = ${parameter(where, filters.brandProfileId)}::text`);
  }
}

export const RAW_SELECT = `
  l.id,
  l.occurred_at,
  to_char(l.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS occurred_at_raw,
  l.trace_id, l.request_id, l.span_id, l.parent_span_id, l.category, l.action, l.status,
  l.source, l.service, l.http_method, l.http_status, l.route, l.platform,
  l.brand_profile_id, l.platform_account_id, l.api_key_id, l.actor_user_id,
  l.post_id, l.distribution_id, l.asset_id, l.duration_ms, l.attempt,
  l.error_code, l.error_message, l.retryable, l.summary, l.details,
  to_char(l.inserted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS inserted_at_raw
`;

export const TAIL_ORDER = "l.inserted_at ASC, l.id ASC";

export function orderByClause(sort: LogsSort): string {
  if (sort === "occurred_at_asc") return "l.occurred_at ASC, l.id ASC";
  if (sort === "duration_desc") {
    return "l.duration_ms DESC NULLS LAST, l.occurred_at DESC, l.id DESC";
  }
  return "l.occurred_at DESC, l.id DESC";
}

export function addCursorPredicate(
  where: WhereState,
  sort: LogsSort,
  cursor: LogsKeysetCursor | undefined,
): void {
  if (!cursor) return;
  if (sort === "duration_desc") {
    if (cursor.kind !== "duration") return;
    const time = parameter(where, cursor.occurredAtRaw);
    const id = parameter(where, cursor.id);
    if (cursor.durationMs === null) {
      addClause(
        where,
        `l.duration_ms IS NULL AND (l.occurred_at, l.id) < (${time}::timestamptz, ${id}::uuid)`,
      );
      return;
    }
    const duration = parameter(where, cursor.durationMs);
    addClause(
      where,
      `(l.duration_ms IS NULL OR l.duration_ms < ${duration}::int
        OR (l.duration_ms = ${duration}::int
            AND (l.occurred_at, l.id) < (${time}::timestamptz, ${id}::uuid)))`,
    );
    return;
  }
  if (cursor.kind !== "position") return;
  const operator = sort === "occurred_at_asc" ? ">" : "<";
  const time = parameter(where, cursor.occurredAtRaw);
  const id = parameter(where, cursor.id);
  addClause(where, `(l.occurred_at, l.id) ${operator} (${time}::timestamptz, ${id}::uuid)`);
}

export function addAfterPredicate(where: WhereState, after: LogsTailCursor | undefined): void {
  if (!after) return;
  const time = parameter(where, after.insertedAtRaw);
  const id = parameter(where, after.id);
  addClause(where, `(l.inserted_at, l.id) > (${time}::timestamptz, ${id}::uuid)`);
}
