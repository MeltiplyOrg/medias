import { Effect } from "effect";
import type { Hono } from "hono";

import { canReadAudit, requireActor } from "../authorization";
import type { ApiWorkerEnvironment } from "../bindings";
import * as contract from "../contract/logs";
import { registerQuery } from "../contract/register";
import { fromPromise } from "../effect/route";
import { runBackgroundEffect } from "../effect/runtime";
import { resolveLogsQuery } from "../activity-logs/query";
import { defaultLogsService } from "../activity-logs/service";
import type { LogsApiService, RunLogsEffect } from "../activity-logs/types";

export type { LogsApiService, ResolvedLogsListQuery } from "../activity-logs/types";

export function registerLogsRoutes(
  app: Hono<ApiWorkerEnvironment>,
  service: LogsApiService = defaultLogsService,
): void {
  registerQuery(app, contract.listActivityLogs, (c, _params, query) =>
    Effect.gen(function* () {
      const actor = requireActor(c);
      const resolved = yield* fromPromise(() => resolveLogsQuery(c, query, actor, Date.now()));
      return yield* service.list(actor, resolved);
    }),
  );

  registerQuery(app, contract.getActivityLogHistogram, (c, _params, query) =>
    Effect.gen(function* () {
      const actor = requireActor(c);
      const resolved = yield* fromPromise(() => resolveLogsQuery(c, query, actor, Date.now()));
      return yield* service.histogram(actor, resolved);
    }),
  );

  registerQuery(app, contract.getActivityLogTrace, (c, { traceId }) =>
    Effect.gen(function* () {
      const actor = requireActor(c);
      return yield* service.trace(actor, traceId, canReadAudit(actor));
    }),
  );

  registerQuery(app, contract.exportActivityLogs, (c, _params, query) =>
    Effect.gen(function* () {
      const actor = requireActor(c);
      const resolved = yield* fromPromise(() => resolveLogsQuery(c, query, actor, Date.now()));
      const run: RunLogsEffect = (effect) => runBackgroundEffect(c, effect);
      return yield* service.export(actor, resolved, run);
    }),
  );
}
