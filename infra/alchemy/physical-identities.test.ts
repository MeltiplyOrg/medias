import { readFileSync } from "node:fs";

import { expect, test } from "bun:test";

import { apiWorkerName } from "./api-worker";
import {
  assetWorkflowName,
  automationWorkerName,
  mediaProcessorName,
  replyWorkflowName,
} from "./automation-worker";
import { frontendAppProps, publicSiteProps } from "./frontends";
import { hyperdriveName } from "./hyperdrive";
import { dlqName, queueName, workloadNames, workloadSettings } from "./queues";
import { parseStageName } from "./stages";
import { oauthStateClassName, stateWorkerName } from "./state-worker";
import {
  assetsBucketName,
  assetsCorsRules,
  assetsLifecycleRules,
  defaultStorageConfig,
} from "./storage";

// Physical identity contract: every name and Durable Object class below is
// the identity a fresh Alchemy install creates for staging (and production).
// Keep this table in lockstep with docs/alchemy.md.

const staging = parseStageName("staging");
const production = parseStageName("production");

test("staging physical names match the fresh-install identities", () => {
  expect(assetsBucketName(staging)).toBe("medias-assets-staging");
  expect(hyperdriveName("authenticated", staging)).toBe("medias-authenticated-staging");
  expect(hyperdriveName("system", staging)).toBe("medias-system-staging");
  expect(apiWorkerName(staging)).toBe("medias-api");
  expect(automationWorkerName(staging)).toBe("medias-automation");
  expect(stateWorkerName(staging)).toBe("medias-state");
  expect(mediaProcessorName(staging)).toBe("medias-media-processor");
  expect(replyWorkflowName(staging)).toBe("medias-reply-staging");
  expect(assetWorkflowName(staging)).toBe("medias-asset-staging");
  expect(frontendAppProps(staging, {}, { version: "test" }).name).toBe("medias-frontend-staging");
  // The public site is created fresh by the same first install.
  expect(publicSiteProps(staging, {}).name).toBe("medias-public-staging");
});

test("production physical names match the fresh-install identities", () => {
  expect(assetsBucketName(production)).toBe("medias-assets-production");
  expect(hyperdriveName("authenticated", production)).toBe("medias-authenticated-production");
  expect(hyperdriveName("system", production)).toBe("medias-system-production");
  expect(apiWorkerName(production)).toBe("medias-api-production");
  expect(automationWorkerName(production)).toBe("medias-automation-production");
  expect(stateWorkerName(production)).toBe("medias-state-production");
  expect(mediaProcessorName(production)).toBe("medias-media-processor-production");
  expect(replyWorkflowName(production)).toBe("medias-reply-production");
  expect(assetWorkflowName(production)).toBe("medias-asset-production");
  expect(frontendAppProps(production, {}, { version: "test" }).name).toBe(
    "medias-frontend-production",
  );
  expect(publicSiteProps(production, {}).name).toBe("medias-public");
});

test("queue and DLQ names cover the twelve workloads in both stages", () => {
  expect(workloadNames).toHaveLength(12);
  for (const workload of workloadNames) {
    expect(queueName(workload, staging)).toBe(`medias-${workload}-staging`);
    expect(dlqName(workload, staging)).toBe(`medias-${workload}-staging-dlq`);
    expect(queueName(workload, production)).toBe(`medias-${workload}-production`);
    expect(dlqName(workload, production)).toBe(`medias-${workload}-production-dlq`);
  }
});

test("workload consumer settings match the workload table", () => {
  const expected = {
    analytics: [10, 3, 3, 120000],
    "asset-processing": [5, 4, 3, 30000],
    "channel-revocation": [10, 3, 3, 30000],
    comments: [10, 3, 3, 120000],
    notifications: [10, 2, 5, 30000],
    "publish-facebook": [5, 1, 5, 300000],
    "publish-instagram": [5, 1, 5, 300000],
    "publish-threads": [5, 1, 5, 300000],
    "publish-tiktok": [5, 1, 5, 300000],
    "publish-youtube": [5, 1, 5, 300000],
    replies: [10, 3, 3, 30000],
    "token-refresh": [10, 2, 3, 120000],
  } as const satisfies Record<
    (typeof workloadNames)[number],
    readonly [number, number, number, number]
  >;
  for (const workload of workloadNames) {
    const settings = workloadSettings(workload);
    expect(
      [
        settings.batchSize,
        settings.maxConcurrency,
        settings.maxRetries,
        settings.visibilityTimeoutMs,
      ],
      workload,
    ).toEqual([...expected[workload]]);
    expect(settings.maxWaitTimeMs).toBe(5000);
    expect(settings.retryDelay).toBe(5);
  }
});

test("bucket CORS and lifecycle rule ids are the installed contract", () => {
  const [cors] = assetsCorsRules(defaultStorageConfig);
  expect(cors?.id).toBe("direct-browser-upload");
  expect(assetsLifecycleRules(defaultStorageConfig).map((rule) => rule.id)).toEqual([
    "abort-incomplete-multipart",
    "expire-staging-objects",
  ]);
});

test("Durable Object classes match the live migration history", () => {
  // The Wrangler configs that originally pinned these names were removed
  // with the Terraform/Wrangler stack (#233); the Alchemy stack itself and
  // the literals below are now the only record of the live identities.
  expect(oauthStateClassName).toBe("OAuthStateCoordinator");
  expect(replyWorkflowName(staging)).toBe("medias-reply-staging");

  const automationWorker = readFileSync(new URL("./automation-worker.ts", import.meta.url), "utf8");
  expect(automationWorker).toContain('className: "MediaProcessorContainer"');
  expect(automationWorker).toContain('className: "ReplyWorkflow"');
  expect(automationWorker).toContain('className: "AssetWorkflow"');
});
