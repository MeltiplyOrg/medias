import { bearerToken } from "@medias/auth";
import {
  createActivityLogWriter,
  elapsedMilliseconds,
  errorDiagnostic,
  log,
  parseTraceparent,
  sanitizeActivityLogInput,
  type ActivityLogInput,
  type ActivityLogSource,
  type ActivityLogWriter,
} from "@medias/observability";
import { Context as Services, Effect } from "effect";
import type { Context } from "hono";

import type { ResolvedActor } from "./actor-types";
import { scheduleBackgroundWork } from "./background-continuation";
import {
  apiActionName,
  maskClientIp,
  mergeValidIds,
  randomSpanId,
  shouldRecordApiRequest,
  validHttpMethod,
  validOptionalUuid,
} from "./activity-log-policy";
import { deletedTargetDetails, requestDetails, resolveIds } from "./activity-log-request";
import type { ActivityLogRequestState, ApiActivityLogIds } from "./activity-log-types";
import {
  Database,
  hasConnectionString,
  type ApiWorkerEnvironment,
  type DatabaseBinding,
} from "./bindings";
import { withSystemTransactionEffect } from "./database";
import { runEffectPromise } from "./effect/runtime";
import type { ApiWorkerEnv } from "./env";
import { observabilityRoute } from "./request-route";
import { responseErrorEnvelope, type ResponseErrorEnvelope } from "./response-error";

export { apiActionName, maskClientIp, shouldRecordApiRequest };

export type ApiActivityLogEventInput = Omit<
  ActivityLogInput,
  | "occurredAt"
  | "orgId"
  | "parentSpanId"
  | "requestId"
  | "service"
  | "source"
  | "spanId"
  | "traceId"
> & {
  readonly orgId?: string | null | undefined;
  readonly parentSpanId?: string | null | undefined;
  readonly requestId?: string | null | undefined;
  readonly service?: ActivityLogInput["service"] | undefined;
  readonly source?: ActivityLogSource | undefined;
  readonly spanId?: string | null | undefined;
  readonly traceId?: string | null | undefined;
};

export interface ApiActivityLogMiddlewareOptions {
  readonly writerFor?: (
    env: ApiWorkerEnv,
    database: DatabaseBinding,
  ) => ActivityLogWriter | null | undefined;
}

const maxExtraEvents = 32;
const writerCache = new WeakMap<object, ActivityLogWriter>();

function activityLogWriterForApi(
  env: ApiWorkerEnv,
  database: DatabaseBinding,
): ActivityLogWriter | null {
  if (!hasConnectionString(database.system)) return null;
  const cacheKey: object | undefined = database.system;
  if (cacheKey === undefined) return null;
  const cached = writerCache.get(cacheKey);
  if (cached) return cached;
  const writer = createActivityLogWriter({
    env,
    service: "api",
    runTransaction: (operation) =>
      runEffectPromise(
        withSystemTransactionEffect((client) =>
          operation({
            query: (text, values) => client.query(text, values),
          }),
        ).pipe(Effect.provideService(Database, database)),
      ),
  });
  writerCache.set(cacheKey, writer);
  return writer;
}

function logActivityFailure(
  env: ApiWorkerEnv,
  context: { readonly requestId: string; readonly traceId: string },
  event: string,
  cause: unknown,
): void {
  log(
    "warn",
    {
      environment: env.ENVIRONMENT,
      request_id: context.requestId,
      service: "api",
      trace_id: context.traceId,
      version: env.VERSION,
    },
    {
      error_code: "activity_log_write_failed",
      event,
      outcome: "failed",
      retry_class: "none",
      ...errorDiagnostic(cause),
    },
  );
}

function safeGetActivityLogState(
  c: Context<ApiWorkerEnvironment>,
): ActivityLogRequestState | undefined {
  try {
    return c.get("activityLog");
  } catch {
    return undefined;
  }
}

export function setApiActivityLogContext(
  c: Context<ApiWorkerEnvironment>,
  patch: ApiActivityLogIds,
): void {
  const state = safeGetActivityLogState(c);
  if (!state) return;
  state.ids = mergeValidIds(state.ids, patch);
}

function buildExtraActivityLogEntry(
  c: Context<ApiWorkerEnvironment>,
  state: ActivityLogRequestState,
  input: ApiActivityLogEventInput,
): ActivityLogInput | null {
  const actor = c.get("actor");
  const orgId = validOptionalUuid(input.orgId ?? actor?.workspace.id);
  if (!orgId) return null;
  const requestId = c.get("requestId");
  const ids = mergeValidIds(state.ids, input);
  return {
    ...input,
    orgId,
    traceId: input.traceId ?? c.get("traceId") ?? requestId,
    requestId: input.requestId ?? requestId,
    spanId: input.spanId ?? randomSpanId(),
    parentSpanId: input.parentSpanId ?? state.spanId,
    occurredAt: new Date().toISOString(),
    durationMs: input.durationMs ?? Math.round(elapsedMilliseconds(state.startedAt)),
    source: input.source ?? (actor?.apiKey ? "api_key" : "web"),
    service: input.service ?? "api",
    brandProfileId: ids.brandProfileId ?? null,
    platformAccountId: ids.platformAccountId ?? null,
    platform: ids.platform ?? null,
    postId: ids.postId ?? null,
    distributionId: ids.distributionId ?? null,
    assetId: ids.assetId ?? null,
  };
}

export function recordApiActivityEvent(
  c: Context<ApiWorkerEnvironment>,
  input: ApiActivityLogEventInput,
): void {
  const state = safeGetActivityLogState(c);
  if (!state || state.events.length >= maxExtraEvents) return;
  try {
    const candidate = buildExtraActivityLogEntry(c, state, input);
    if (!candidate) return;
    sanitizeActivityLogInput(candidate, { service: "api" });
    state.events.push(candidate);
  } catch (cause) {
    logActivityFailure(
      c.env,
      { requestId: c.get("requestId"), traceId: c.get("traceId") },
      "activity_log_event_dropped",
      cause,
    );
  }
}

function requestSource(
  c: Context<ApiWorkerEnvironment>,
  actor: ResolvedActor | undefined,
): ActivityLogSource {
  if (actor?.apiKey) return "api_key";
  const token = bearerToken(c.req.header("Authorization"));
  return token?.startsWith("mlt_key_") ? "api_key" : "web";
}

function resolveRequestWriter(
  c: Context<ApiWorkerEnvironment>,
  writerFor: ApiActivityLogMiddlewareOptions["writerFor"],
): ActivityLogWriter | null | undefined {
  const database = Services.get(c.var.bindings, Database);
  return writerFor !== undefined
    ? writerFor(c.env, database)
    : activityLogWriterForApi(c.env, database);
}

interface ApiRequestEntryInput {
  readonly actor: ResolvedActor | undefined;
  readonly c: Context<ApiWorkerEnvironment>;
  readonly durationMs: number;
  readonly envelope: ResponseErrorEnvelope | undefined;
  readonly failed: boolean;
  readonly ids: ApiActivityLogIds;
  readonly method: string;
  readonly orgId: string;
  readonly requestId: string;
  readonly route: string;
  readonly source: ActivityLogSource;
  readonly state: ActivityLogRequestState;
  readonly status: number;
  readonly traceId: string;
}

function requestErrorFields(
  status: number,
  envelope: ResponseErrorEnvelope | undefined,
  failed: boolean,
): Pick<ActivityLogInput, "errorCode" | "errorMessage" | "retryable"> {
  return {
    errorCode: envelope?.code ?? (failed ? "internal_error" : null),
    errorMessage: envelope?.message ?? (failed ? "An unexpected error occurred." : null),
    retryable: status >= 500 || status === 429 ? true : null,
  };
}

function buildApiRequestEntry(input: ApiRequestEntryInput): ActivityLogInput {
  const { actor, c, envelope, ids, method, route, source, state, status } = input;
  const targetDetails = deletedTargetDetails(method, route, ids);
  const details = {
    ...requestDetails(c),
    ...(targetDetails ?? {}),
  };
  return {
    orgId: input.orgId,
    occurredAt: new Date().toISOString(),
    traceId: input.traceId,
    requestId: input.requestId,
    spanId: state.spanId,
    parentSpanId: state.parentSpanId,
    category: "api_request",
    action: apiActionName(method, route),
    status: status >= 400 ? "failed" : "succeeded",
    source,
    service: "api",
    httpMethod: validHttpMethod(method),
    httpStatus: status,
    route,
    platform: ids.platform ?? null,
    brandProfileId: ids.brandProfileId ?? null,
    platformAccountId: ids.platformAccountId ?? null,
    apiKeyId: actor?.apiKey?.id ?? null,
    actorUserId: validOptionalUuid(actor?.userId) ?? null,
    postId: ids.postId ?? null,
    distributionId: ids.distributionId ?? null,
    assetId: ids.assetId ?? null,
    durationMs: Math.round(input.durationMs),
    ...requestErrorFields(status, envelope, input.failed),
    details,
  };
}

async function writeApiActivityEntries(
  c: Context<ApiWorkerEnvironment>,
  writer: ActivityLogWriter,
  entries: readonly ActivityLogInput[],
  trace: { readonly requestId: string; readonly traceId: string },
): Promise<void> {
  const sanitizedEntries = entries.map((entry) =>
    sanitizeActivityLogInput(entry, { service: "api" }),
  );
  const write = Promise.resolve()
    .then(() => writer.writeBatch(sanitizedEntries))
    .catch((cause: unknown) => {
      logActivityFailure(c.env, trace, "api_activity_log_write_failed", cause);
    });
  if (c.env.ENVIRONMENT === "test") {
    await write;
  } else {
    scheduleBackgroundWork(c, write);
  }
}

async function finishApiRequestLog(
  c: Context<ApiWorkerEnvironment>,
  state: ActivityLogRequestState,
  response: Response | undefined,
  failure: { readonly cause: unknown } | undefined,
  writerFor: ApiActivityLogMiddlewareOptions["writerFor"],
): Promise<void> {
  const method = c.req.method.toUpperCase();
  const path = c.req.path;
  const durationMs = elapsedMilliseconds(state.startedAt);
  const actor = c.get("actor");
  const source = requestSource(c, actor);
  const status = response?.status ?? 500;
  const shouldRecord = shouldRecordApiRequest({ durationMs, method, path, source, status });
  if (!shouldRecord && state.events.length === 0) return;
  const orgId = validOptionalUuid(actor?.workspace.id);
  if (!orgId) return;
  const writer = resolveRequestWriter(c, writerFor);
  if (!writer) return;
  const requestId = c.get("requestId");
  const traceId = c.get("traceId") ?? requestId;
  const route = observabilityRoute(c);
  const envelope = response ? await responseErrorEnvelope(response) : undefined;
  const ids = resolveIds(c, state, status, route);
  const entries: ActivityLogInput[] = [];
  if (shouldRecord) {
    entries.push(
      buildApiRequestEntry({
        actor,
        c,
        durationMs,
        envelope,
        failed: failure !== undefined,
        ids,
        method,
        orgId,
        requestId,
        route,
        source,
        state,
        status,
        traceId,
      }),
    );
  }
  entries.push(...state.events);
  if (entries.length === 0) return;
  await writeApiActivityEntries(c, writer, entries, { requestId, traceId });
}

function createRequestLogState(c: Context<ApiWorkerEnvironment>): ActivityLogRequestState {
  const startedAt = performance.now();
  const activeTraceparent = parseTraceparent(c.get("traceparent"));
  const incomingTraceparent = parseTraceparent(c.req.header("traceparent"));
  const parentSpanId = incomingTraceparent?.spanId ?? null;
  const spanId =
    activeTraceparent && activeTraceparent.spanId !== parentSpanId
      ? activeTraceparent.spanId
      : randomSpanId();
  return { events: [], ids: {}, parentSpanId, spanId, startedAt };
}

export function apiActivityLogMiddleware(
  options: ApiActivityLogMiddlewareOptions = {},
): (c: Context<ApiWorkerEnvironment, "/api/v1/*">, next: () => Promise<void>) => Promise<void> {
  return async (c, next) => {
    const state = createRequestLogState(c);
    c.set("activityLog", state);
    let failure: { readonly cause: unknown } | undefined;
    try {
      await next();
    } catch (cause) {
      failure = { cause };
    }
    try {
      await finishApiRequestLog(
        c,
        state,
        failure === undefined ? c.res : undefined,
        failure,
        options.writerFor,
      );
    } catch (cause) {
      logActivityFailure(
        c.env,
        { requestId: c.get("requestId"), traceId: c.get("traceId") },
        "api_activity_log_middleware_failed",
        cause,
      );
    }
    if (failure !== undefined) throw failure.cause;
  };
}
