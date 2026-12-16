import { expect, test } from "bun:test";
import type * as queues from "@distilled.cloud/cloudflare/queues";
import { Credentials } from "@distilled.cloud/cloudflare/Credentials";
import { CloudflareEnvironment } from "@alchemy.run/cloudflare";
import { AlchemyContext } from "alchemy";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schedule from "effect/Schedule";
import { noopSession } from "alchemy/Report";

import {
  QueueConsumer,
  QueueConsumerApi,
  QueueConsumerProvider,
  createQueueConsumerProviderService,
  queueConsumerProviderService,
  type QueueConsumerAttributes,
  type QueueConsumerProps,
} from "./queue-consumer";

const accountId = "0123456789abcdef0123456789abcdef";
const queueId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const workerProps: QueueConsumerProps = {
  queueId,
  type: "worker",
  scriptName: "medias-automation-dev_openbot",
  deadLetterQueue: "medias-analytics-dev_openbot-dlq",
  settings: {
    batchSize: 10,
    maxConcurrency: 3,
    maxRetries: 3,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
};

const pullProps: QueueConsumerProps = {
  queueId,
  type: "http_pull",
  settings: { batchSize: 100, retryDelay: 60, visibilityTimeoutMs: 300000 },
};

const workerResult = (consumerId = "consumer-1"): queues.ConsumersCreateResultWorker => ({
  consumerId,
  type: "worker",
  scriptName: workerProps.scriptName,
  deadLetterQueue: workerProps.deadLetterQueue,
  settings: workerProps.settings,
});

const pullResult = (consumerId = "pull-1"): queues.ConsumersCreateResultHTTPPull => ({
  consumerId,
  type: "http_pull",
  settings: pullProps.settings,
});

const api = (
  overrides: Partial<typeof QueueConsumerApi.Service> = {},
): typeof QueueConsumerApi.Service => ({
  create: () => Effect.succeed(workerResult()),
  update: () => Effect.succeed(workerResult()),
  get: () => Effect.succeed(workerResult()),
  remove: () => Effect.succeed({}),
  list: () => Effect.succeed([]),
  ...overrides,
});

const credentials = Effect.succeed({
  type: "apiToken" as const,
  apiToken: Redacted.make("test-token"),
  accountId,
  source: { type: "env" as const },
});

const run = <A, E>(
  effect: Effect.Effect<A, E, QueueConsumerApi | CloudflareEnvironment>,
  fakeApi = api(),
) =>
  Effect.runPromise(
    effect.pipe(
      Effect.provideService(QueueConsumerApi, fakeApi),
      Effect.provideService(CloudflareEnvironment, credentials),
    ),
  );

const base = {
  id: "Consumer",
  fqn: "medias.dev_openbot.Consumer",
  instanceId: "instance",
};

const lifecycle = {
  ...base,
  session: noopSession,
  bindings: [],
};

const first = <A>(items: readonly A[]) => {
  const value = items[0];
  if (value === undefined) throw new Error("expected a recorded API call");
  return value;
};

const attributesFor = (props: QueueConsumerProps, consumerId: string): QueueConsumerAttributes => ({
  consumerId,
  queueId: props.queueId,
  accountId,
  type: props.type,
  scriptName: props.scriptName,
  deadLetterQueue: props.deadLetterQueue,
  settings: props.settings,
});

test("worker consumer reconcile creates then updates with dead-letter and worker settings", async () => {
  const calls: string[] = [];
  const updates: queues.UpdateConsumerRequest[] = [];
  const fake = api({
    create: (input) => {
      calls.push(`create:${input.type}:${input.scriptName ?? ""}`);
      return Effect.succeed(workerResult("worker-created"));
    },
    update: (input) => {
      updates.push(input);
      return Effect.succeed(workerResult(input.consumerId));
    },
  });
  const output = await run(
    queueConsumerProviderService.reconcile({
      ...lifecycle,
      news: workerProps,
      olds: undefined,
      output: undefined,
    }),
    fake,
  );
  expect(calls).toEqual(["create:worker:medias-automation-dev_openbot"]);
  expect(updates).toHaveLength(1);
  expect(first(updates).deadLetterQueue).toBe(workerProps.deadLetterQueue);
  expect(first(updates).settings).toEqual(workerProps.settings);
  expect(output).toEqual(attributesFor(workerProps, "worker-created"));
});

test("http_pull consumer reconcile sends exact pull settings without worker fields", async () => {
  const creates: queues.CreateConsumerRequest[] = [];
  const updates: queues.UpdateConsumerRequest[] = [];
  const fake = api({
    create: (input) => {
      creates.push(input);
      return Effect.succeed(pullResult());
    },
    update: (input) => {
      updates.push(input);
      return Effect.succeed(pullResult(input.consumerId));
    },
  });
  const output = await run(
    queueConsumerProviderService.reconcile({
      ...lifecycle,
      news: pullProps,
      olds: undefined,
      output: undefined,
    }),
    fake,
  );
  expect(first(creates).type).toBe("http_pull");
  expect(first(creates).scriptName).toBeUndefined();
  expect(first(creates).deadLetterQueue).toBeUndefined();
  expect(first(updates).settings).toEqual(pullProps.settings);
  expect(output).toEqual(attributesFor(pullProps, "pull-1"));
});

test("read adopts an existing matching worker consumer without replacement", async () => {
  const fake = api({ list: () => Effect.succeed([workerResult("existing-worker")]) });
  const adopted = await run(
    queueConsumerProviderService.read({ ...base, olds: workerProps, output: undefined }),
    fake,
  );
  expect(adopted).toEqual(attributesFor(workerProps, "existing-worker"));

  const diff = await run(
    queueConsumerProviderService.diff({
      ...base,
      olds: workerProps,
      news: workerProps,
      oldBindings: [],
      newBindings: [],
      output: attributesFor(workerProps, "existing-worker"),
    }),
    fake,
  );
  expect(diff).toEqual({ action: "noop" });
});

test("consumer conflict falls back to the matching consumer and conflicting scripts fail", async () => {
  const updates: string[] = [];
  const conflict = { _tag: "ConsumerAlreadyExists", message: "already exists" };
  const matching = api({
    create: () => Effect.fail(conflict),
    list: () => Effect.succeed([workerResult("adopted-conflict")]),
    update: (input) => {
      updates.push(input.consumerId);
      return Effect.succeed(workerResult(input.consumerId));
    },
  });
  const output = await run(
    queueConsumerProviderService.reconcile({
      ...lifecycle,
      news: workerProps,
      olds: undefined,
      output: undefined,
    }),
    matching,
  );
  expect(updates).toEqual(["adopted-conflict"]);
  expect(output.consumerId).toBe("adopted-conflict");

  const conflicting = api({
    create: () => Effect.fail(conflict),
    list: () => Effect.succeed([{ ...workerResult("foreign"), scriptName: "another-worker" }]),
  });
  const exit = await Effect.runPromise(
    queueConsumerProviderService
      .reconcile({ ...lifecycle, news: workerProps, olds: undefined, output: undefined })
      .pipe(
        Effect.exit,
        Effect.provideService(QueueConsumerApi, conflicting),
        Effect.provideService(CloudflareEnvironment, credentials),
      ),
  );
  expect(Exit.isFailure(exit)).toBe(true);
});

test("delete is idempotent when Cloudflare reports the consumer missing", async () => {
  const missing = { _tag: "ConsumerNotFound", message: "missing" };
  let getCalls = 0;
  const fake = api({
    remove: () => Effect.fail(missing),
    get: () => {
      getCalls += 1;
      return Effect.succeed(workerResult());
    },
  });
  const result = await run(
    queueConsumerProviderService.delete({
      ...lifecycle,
      olds: workerProps,
      output: attributesFor(workerProps, "deleted-worker"),
    }),
    fake,
  );
  expect(result).toBeUndefined();
  expect(getCalls).toBe(0);
});

test("delete polls getConsumer until detachment propagates", async () => {
  const fastProvider = createQueueConsumerProviderService({
    readinessSchedule: Schedule.recurs(3),
    detachSchedule: Schedule.recurs(3),
  });
  let getCalls = 0;
  let removeCalls = 0;
  const fake = api({
    remove: () => {
      removeCalls += 1;
      return Effect.succeed({});
    },
    get: () => {
      getCalls += 1;
      return getCalls < 3
        ? Effect.succeed(workerResult("detaching-worker"))
        : Effect.fail({ _tag: "ConsumerNotFound", message: "detached" });
    },
  });
  await run(
    fastProvider.delete({
      ...lifecycle,
      olds: workerProps,
      output: attributesFor(workerProps, "detaching-worker"),
    }),
    fake,
  );
  expect(removeCalls).toBe(1);
  expect(getCalls).toBe(3);
});

test("worker script rename detaches the old consumer and recreates for the new script", async () => {
  const fastProvider = createQueueConsumerProviderService({
    readinessSchedule: Schedule.recurs(3),
    detachSchedule: Schedule.recurs(3),
  });
  const renamedProps: QueueConsumerProps = {
    ...workerProps,
    scriptName: "medias-automation-v2-dev_openbot",
  };
  const events: string[] = [];
  let detached = false;
  let detachPolls = 0;
  const fake = api({
    get: (input) => {
      events.push(`get:${input.consumerId}`);
      if (!detached) return Effect.succeed(workerResult(input.consumerId));
      detachPolls += 1;
      return detachPolls < 2
        ? Effect.succeed(workerResult(input.consumerId))
        : Effect.fail({ _tag: "ConsumerNotFound", message: "detached" });
    },
    remove: (input) => {
      events.push(`remove:${input.consumerId}`);
      detached = true;
      return Effect.succeed({});
    },
    create: (input) => {
      events.push(`create:${input.scriptName ?? ""}`);
      return Effect.succeed({
        ...workerResult("worker-recreated"),
        scriptName: input.scriptName,
      });
    },
    update: (input) => {
      events.push(`update:${input.consumerId}:${input.scriptName ?? ""}`);
      return Effect.succeed({
        ...workerResult(input.consumerId),
        scriptName: input.scriptName,
      });
    },
  });
  const output = await run(
    fastProvider.reconcile({
      ...lifecycle,
      olds: workerProps,
      news: renamedProps,
      output: attributesFor(workerProps, "worker-old"),
    }),
    fake,
  );
  expect(events).toEqual([
    "get:worker-old",
    "remove:worker-old",
    "get:worker-old",
    "get:worker-old",
    "create:medias-automation-v2-dev_openbot",
    "update:worker-recreated:medias-automation-v2-dev_openbot",
  ]);
  expect(output.consumerId).toBe("worker-recreated");
  expect(output.scriptName).toBe("medias-automation-v2-dev_openbot");
});

test("reconcile retries transient QueueNotFound and QueueHandlerMissing without retrying fatal errors", async () => {
  const fastProvider = createQueueConsumerProviderService({
    readinessSchedule: Schedule.recurs(3),
    detachSchedule: Schedule.recurs(3),
  });
  let createAttempts = 0;
  let updateAttempts = 0;
  const transient = api({
    create: () => {
      createAttempts += 1;
      if (createAttempts === 1) {
        return Effect.fail({ _tag: "QueueNotFound", message: "queue propagating" });
      }
      if (createAttempts === 2) {
        return Effect.fail({ _tag: "QueueHandlerMissing", message: "handler propagating" });
      }
      return Effect.succeed(workerResult("worker-ready"));
    },
    update: (input) => {
      updateAttempts += 1;
      if (updateAttempts === 1) {
        return Effect.fail({ _tag: "QueueHandlerMissing", message: "handler propagating" });
      }
      return Effect.succeed(workerResult(input.consumerId));
    },
  });
  const output = await run(
    fastProvider.reconcile({
      ...lifecycle,
      news: workerProps,
      olds: undefined,
      output: undefined,
    }),
    transient,
  );
  expect(createAttempts).toBe(3);
  expect(updateAttempts).toBe(2);
  expect(output.consumerId).toBe("worker-ready");

  let fatalAttempts = 0;
  const fatal = api({
    create: () => {
      fatalAttempts += 1;
      return Effect.fail({ _tag: "Unauthorized", message: "bad token" });
    },
  });
  const exit = await Effect.runPromise(
    fastProvider
      .reconcile({ ...lifecycle, news: workerProps, olds: undefined, output: undefined })
      .pipe(
        Effect.exit,
        Effect.provideService(QueueConsumerApi, fatal),
        Effect.provideService(CloudflareEnvironment, credentials),
      ),
  );
  expect(Exit.isFailure(exit)).toBe(true);
  expect(fatalAttempts).toBe(1);
});

test("diff updates changed settings and replaces queue or consumer type changes", async () => {
  const output = attributesFor(workerProps, "worker-created");
  const diffInput = {
    ...base,
    olds: workerProps,
    oldBindings: [],
    newBindings: [],
    output,
  };
  const updated = await run(
    queueConsumerProviderService.diff({
      ...diffInput,
      news: {
        ...workerProps,
        settings: { ...workerProps.settings, batchSize: 20 },
      },
    }),
  );
  expect(updated).toEqual({ action: "update" });
  const replaced = await run(
    queueConsumerProviderService.diff({
      ...diffInput,
      news: { queueId, type: "http_pull", settings: pullProps.settings },
    }),
  );
  expect(replaced).toEqual({ action: "replace", deleteFirst: true });
});

test("worker consumer rejects visibilityTimeoutMs which Cloudflare only allows on http_pull", async () => {
  const exit = await Effect.runPromise(
    queueConsumerProviderService
      .reconcile({
        ...lifecycle,
        news: {
          ...workerProps,
          settings: { ...workerProps.settings, visibilityTimeoutMs: 120000 },
        },
        olds: undefined,
        output: undefined,
      })
      .pipe(
        Effect.exit,
        Effect.provideService(QueueConsumerApi, api()),
        Effect.provideService(CloudflareEnvironment, credentials),
      ),
  );
  expect(Exit.isFailure(exit)).toBe(true);
  expect(String(exit)).toContain("worker queue consumers cannot have visibilityTimeoutMs");
});

test("QueueConsumerProvider live variant binds QueueConsumerApi without requiring it in apply context", async () => {
  const requests: Array<{ method: string; url: string; body: unknown }> = [];
  const mockHttp = HttpClient.make((request) =>
    Effect.sync(() => {
      const bodyText =
        request.body._tag === "Uint8Array"
          ? new TextDecoder().decode(request.body.body)
          : undefined;
      requests.push({
        method: request.method,
        url: request.url,
        body: bodyText ? JSON.parse(bodyText) : undefined,
      });
      if (request.method === "GET" && request.url.endsWith("/consumers")) {
        return HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify({ success: true, errors: [], messages: [], result: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      }
      if (request.method === "DELETE") {
        return HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify({ success: true, errors: [], messages: [], result: {} }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      }
      if (request.method === "GET") {
        return HttpClientResponse.fromWeb(
          request,
          new Response(
            JSON.stringify({
              success: false,
              errors: [{ code: 11009, message: "consumer not found" }],
              messages: [],
              result: null,
            }),
            {
              status: 404,
              headers: { "content-type": "application/json" },
            },
          ),
        );
      }
      return HttpClientResponse.fromWeb(
        request,
        new Response(
          JSON.stringify({
            success: true,
            errors: [],
            messages: [],
            result: {
              consumer_id: "live-consumer-1",
              type: "worker",
              script_name: workerProps.scriptName,
              dead_letter_queue: workerProps.deadLetterQueue,
              settings: {
                batch_size: workerProps.settings?.batchSize,
                max_concurrency: workerProps.settings?.maxConcurrency,
                max_retries: workerProps.settings?.maxRetries,
                max_wait_time_ms: workerProps.settings?.maxWaitTimeMs,
                retry_delay: workerProps.settings?.retryDelay,
              },
            },
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        ),
      );
    }),
  );

  const liveCredentials = Effect.succeed({
    type: "apiToken" as const,
    apiToken: Redacted.make("test-token"),
    accountId,
    apiBaseUrl: "https://api.cloudflare.com/client/v4",
  });

  const providerLayer = QueueConsumerProvider.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(AlchemyContext, { dev: false } as unknown as AlchemyContext["Service"]),
        Layer.succeed(CloudflareEnvironment, credentials),
        Layer.succeed(Credentials, liveCredentials),
        Layer.succeed(HttpClient.HttpClient, mockHttp),
      ),
    ),
  );

  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const dual = yield* QueueConsumer.Provider;
      const live = yield* dual.modes!.live;
      const readEmpty = yield* live.read!({ ...base, olds: workerProps, output: undefined });
      const created = yield* live.reconcile({
        ...lifecycle,
        news: workerProps,
        olds: undefined,
        output: undefined,
      });
      yield* live.delete({
        ...lifecycle,
        olds: workerProps,
        output: created,
      });
      return { readEmpty, created };
    }).pipe(
      Effect.provide(providerLayer),
      // Deliberately omit QueueConsumerApi from call-time context to mirror Alchemy Apply.
      Effect.provideService(CloudflareEnvironment, credentials),
    ),
  );

  expect(result.readEmpty).toBeUndefined();
  expect(result.created).toEqual(attributesFor(workerProps, "live-consumer-1"));
  const postRequest = requests.find((entry) => entry.method === "POST");
  expect(postRequest?.body).toEqual({
    script_name: workerProps.scriptName,
    type: "worker",
    dead_letter_queue: workerProps.deadLetterQueue,
    settings: {
      batch_size: 10,
      max_concurrency: 3,
      max_retries: 3,
      max_wait_time_ms: 5000,
      retry_delay: 5,
    },
  });
});
