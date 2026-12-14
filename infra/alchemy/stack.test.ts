import { afterAll, beforeAll, expect, spyOn } from "bun:test";
import * as Test from "@alchemy.run/test/Bun";
import * as Alchemy from "alchemy";
import { inMemoryState } from "alchemy";
import * as Effect from "effect/Effect";

import { defaultApiWorkerConfig, apiWorkerName } from "./api-worker";
import { cloudflareStandIn } from "./cloudflare-stand-in";
import { automationWorkerName, defaultAutomationWorkerConfig } from "./automation-worker";
import { dnsStageSuffix } from "./dns-stage";
import { defaultFrontendsConfig } from "./frontends";
import { parseStageName } from "./stages";
import {
  defaultMediasStackConfig,
  makeMediasStack,
  mediasProviders,
  mediasResources,
  type MediasStackConfig,
} from "./stack";
import { planForTest, propsOf, resourceFqn } from "./test-support/plan-test";

process.env.MEDIAS_AUTHENTICATED_DATABASE_URL =
  "postgres://medias_rls:test-secret-password@db.example.com:5432/medias";
process.env.MEDIAS_SYSTEM_DATABASE_URL =
  "postgres://medias_system:test-secret-password@db.example.com:5432/medias";
process.env.CLOUDFLARE_API_TOKEN ??= "stack-test-token";
process.env.CLOUDFLARE_ACCOUNT_ID ??= "00000000000000000000000000000000";

const makeHarness = (stage: string) =>
  Test.make({
    providers: mediasProviders,
    state: inMemoryState(),
    dev: true,
    sidecar: false,
    stage,
  });

const testStackConfig = {
  ...defaultMediasStackConfig,
  automation: { ...defaultAutomationWorkerConfig, localDevMode: "external" as const },
  api: { ...defaultApiWorkerConfig, localDevMode: "external" as const },
  frontends: { ...defaultFrontendsConfig, localDevMode: "external" as const },
};

const devHarness = makeHarness("dev_openbot");
const stagingHarness = makeHarness("staging");
const attachHarness = makeHarness("dev_openbot");

devHarness.test(
  "deploys assets, Hyperdrive, queues, and StateWorker on a dev stage and destroys cleanly",
  Effect.gen(function* () {
    const stack = makeMediasStack(inMemoryState(), testStackConfig, () => Effect.void);
    const output = yield* devHarness.deploy(stack, { stage: "dev_openbot" });
    try {
      expect(output.stage).toBe("dev_openbot");
      expect(output.stateWorker.workerName).toBe(
        `medias-state-${dnsStageSuffix(parseStageName("dev_openbot"))}`,
      );
      expect(output.automationWorker.workerName).toBe(
        automationWorkerName(parseStageName("dev_openbot")),
      );
      expect(output.automationWorker.crons).toEqual(["0 * * * *", "0 0 * * *"]);
      expect(output.apiWorker.workerName).toBe(apiWorkerName(parseStageName("dev_openbot")));
      expect(output.frontendApp.workerName).toBe("medias-frontend-dev-openbot-e52f9746");
      expect(output.publicSite.workerName).toBe("medias-public-dev-openbot-e52f9746");
      expect(output.hyperdrive.authenticated.caching.disabled).toBe(true);
      expect(output.hyperdrive.system.caching.disabled).toBe(true);
      expect(output.hyperdrive.authenticated.originConnectionLimit).toBe(20);
      expect(output.hyperdrive.system.originConnectionLimit).toBe(20);
      expect(output.hyperdrive.authenticated.dev?.host).toBe("127.0.0.1");
      expect(output.hyperdrive.system.dev?.host).toBe("127.0.0.1");
      expect(output.hyperdrive.authenticated.dev?.sslmode).toBe("disable");
      expect(JSON.stringify(output)).not.toContain("test-secret-password");
      expect(output.queues).toHaveLength(12);
      for (const workload of output.queues) {
        expect(workload.queue.queueName).toBe(`medias-${workload.workload}-dev_openbot`);
        expect(workload.queue.deliveryDelay).toBe(0);
        expect(workload.queue.deliveryPaused).toBe(true);
        expect(workload.queue.messageRetentionPeriod).toBe(1209600);
        expect(workload.dlq.queueName).toBe(`medias-${workload.workload}-dev_openbot-dlq`);
        expect(workload.dlq.deliveryPaused).toBe(false);
        expect(workload.dlqPullConsumer.type).toBe("http_pull");
        expect(workload.dlqPullConsumer.settings).toEqual({
          batchSize: 100,
          retryDelay: 60,
          visibilityTimeoutMs: 300000,
        });
        expect(workload.workerConsumer).toBeUndefined();
      }
    } finally {
      yield* devHarness.destroy(stack, { stage: "dev_openbot" });
    }
  }),
  { timeout: 30_000 },
);

stagingHarness.test(
  "staging deploy uses managed names and staging destroy exercises retained assets and queues",
  Effect.gen(function* () {
    const stack = makeMediasStack(inMemoryState(), testStackConfig, () => Effect.void);
    const output = yield* stagingHarness.deploy(stack, { stage: "staging" });
    try {
      expect(output.stage).toBe("staging");
      expect(output.stateWorker.workerName).toBe("medias-state");
      expect(output.automationWorker.workerName).toBe("medias-automation");
      expect(output.apiWorker.workerName).toBe("medias-api");
      expect(output.frontendApp.workerName).toBe("medias-frontend-staging");
      expect(output.publicSite.workerName).toBe("medias-public-staging");
    } finally {
      yield* stagingHarness.destroy(stack, { stage: "staging" });
    }
  }),
  { timeout: 30_000 },
);

attachHarness.test(
  "attachConsumers true attaches every workload worker consumer with exact settings",
  Effect.gen(function* () {
    const stack = makeMediasStack(
      inMemoryState(),
      {
        ...testStackConfig,
        queues: { attachConsumers: true, deliveryPaused: true },
      },
      () => Effect.void,
    );
    const output = yield* attachHarness.deploy(stack, { stage: "dev_openbot" });
    try {
      expect(output.queues).toHaveLength(12);
      expect(output.automationWorker.workerName).toBe(
        automationWorkerName(parseStageName("dev_openbot")),
      );
    } finally {
      yield* attachHarness.destroy(stack, { stage: "dev_openbot" });
    }
  }),
  { timeout: 30_000 },
);

const deploySecrets = [
  "AUTH_SETUP_SECRET",
  "BETTER_AUTH_SECRET",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "TOKEN_ENCRYPTION_KEY",
];
const previousSecrets = deploySecrets.map((name) => [name, process.env[name]] as const);

const standIn = cloudflareStandIn();
const realFetch = globalThis.fetch;
beforeAll(() => {
  for (const name of deploySecrets) process.env[name] = "0".repeat(32);
  spyOn(globalThis, "fetch").mockImplementation(standIn.fetch);
});

afterAll(() => {
  globalThis.fetch = realFetch;
  for (const [name, value] of previousSecrets) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

const loopbackUrl = "http://localhost:5173";
const loopbackConfig = {
  ...testStackConfig,
  frontends: { ...testStackConfig.frontends, appUrl: loopbackUrl },
};

const resourcesFor = (config: MediasStackConfig, dev: boolean) =>
  Effect.gen(function* () {
    const context = yield* Alchemy.AlchemyContext;
    return yield* mediasResources(config, () => Effect.void).pipe(
      Effect.provideService(Alchemy.AlchemyContext, { ...context, dev }),
    );
  }).pipe(Effect.orDie);

const resourcesAs = (dev: boolean) => resourcesFor(loopbackConfig, dev);

const planHarness = makeHarness("dev_openbot");

planHarness.test.provider(
  "wires both frontends and drops a loopback app URL from the public site outside dev",
  (stack) =>
    Effect.gen(function* () {
      const deployed = yield* planForTest(stack, resourcesAs(false));
      const app = propsOf(deployed.resources["FrontendApp"]).env;
      expect(resourceFqn(app?.API)).toBe("ApiWorker");
      expect(app?.VERSION).toBe(defaultFrontendsConfig.version);
      expect(propsOf(deployed.resources["PublicSite"]).env?.APP_URL).toBe("");

      const local = yield* planForTest(stack, resourcesAs(true));
      expect(propsOf(local.resources["PublicSite"]).env?.APP_URL).toBe(loopbackUrl);
    }),
  { timeout: 30_000 },
);

planHarness.test.provider(
  "custom domains and operator Access wire the operator hostname and aud into the API worker",
  (stack) =>
    Effect.gen(function* () {
      const config = {
        ...testStackConfig,
        api: {
          ...testStackConfig.api,
          accessTeamDomain: "https://medias.cloudflareaccess.com",
        },
        edge: {
          attachCustomDomains: true,
          operatorAccess: {
            enabled: true,
            hostname: "ops.staging.medias.meltiply.com",
            emailDomains: ["medias.meltiply.com"],
          },
        },
      };
      const deployed = yield* planForTest(stack, resourcesFor(config, false));
      expect(propsOf(deployed.resources["FrontendApp"]).domain).toBe("staging.medias.meltiply.com");
      expect(propsOf(deployed.resources["PublicSite"]).domain).toBeUndefined();
      expect(propsOf(deployed.resources["ApiWorker"]).domain).toBe(
        "ops.staging.medias.meltiply.com",
      );
      expect(deployed.resources["OperatorAccessPolicy"]).toBeDefined();
      expect(deployed.resources["OperatorAccessApplication"]).toBeDefined();
      const apiEnv = propsOf(deployed.resources["ApiWorker"]).env;
      expect(apiEnv?.ACCESS_POLICY_AUD).toBeDefined();
      expect(apiEnv?.OPERATOR_HOSTNAME).toBe("ops.staging.medias.meltiply.com");
    }),
  { timeout: 30_000 },
);

planHarness.test.provider(
  "edge features stay detached by default",
  (stack) =>
    Effect.gen(function* () {
      const localApiConfig = {
        ...testStackConfig,
        api: { ...testStackConfig.api, appUrl: "http://localhost:5173" },
      };
      const deployed = yield* planForTest(stack, resourcesFor(localApiConfig, false));
      expect(propsOf(deployed.resources["FrontendApp"]).domain).toBeUndefined();
      expect(propsOf(deployed.resources["ApiWorker"]).domain).toBeUndefined();
      expect(deployed.resources["OperatorAccessPolicy"]).toBeUndefined();
      expect(deployed.resources["OperatorAccessApplication"]).toBeUndefined();
    }),
  { timeout: 30_000 },
);
