import { expect, test } from "bun:test";

import {
  dlqName,
  queueName,
  workloadNames,
  workloadSettings,
  type WorkloadName,
  type WorkloadSettings,
} from "./queues";
import { parseStageName } from "./stages";

const expected: Record<WorkloadName, WorkloadSettings> = {
  analytics: {
    batchSize: 10,
    maxConcurrency: 3,
    maxRetries: 3,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  "asset-processing": {
    batchSize: 5,
    maxConcurrency: 4,
    maxRetries: 3,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  "channel-revocation": {
    batchSize: 10,
    maxConcurrency: 3,
    maxRetries: 3,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  comments: {
    batchSize: 10,
    maxConcurrency: 3,
    maxRetries: 3,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  notifications: {
    batchSize: 10,
    maxConcurrency: 2,
    maxRetries: 5,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  "publish-facebook": {
    batchSize: 5,
    maxConcurrency: 1,
    maxRetries: 5,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  "publish-instagram": {
    batchSize: 5,
    maxConcurrency: 1,
    maxRetries: 5,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  "publish-threads": {
    batchSize: 5,
    maxConcurrency: 1,
    maxRetries: 5,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  "publish-tiktok": {
    batchSize: 5,
    maxConcurrency: 1,
    maxRetries: 5,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  "publish-youtube": {
    batchSize: 5,
    maxConcurrency: 1,
    maxRetries: 5,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  replies: {
    batchSize: 10,
    maxConcurrency: 3,
    maxRetries: 3,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
  "token-refresh": {
    batchSize: 10,
    maxConcurrency: 2,
    maxRetries: 3,
    maxWaitTimeMs: 5000,
    retryDelay: 5,
  },
};

test("all twelve workload consumer settings match the shared workload table exactly", () => {
  expect(workloadNames).toEqual([
    "analytics",
    "asset-processing",
    "channel-revocation",
    "comments",
    "notifications",
    "publish-facebook",
    "publish-instagram",
    "publish-threads",
    "publish-tiktok",
    "publish-youtube",
    "replies",
    "token-refresh",
  ]);
  expect(Object.fromEntries(workloadNames.map((name) => [name, workloadSettings(name)]))).toEqual(
    expected,
  );
});

test("queue and DLQ names match the established naming conventions", () => {
  for (const stageName of ["staging", "production", "dev_openbot", "pr-218"]) {
    const stage = parseStageName(stageName);
    expect(queueName("analytics", stage)).toBe(`medias-analytics-${stageName}`);
    expect(dlqName("analytics", stage)).toBe(`medias-analytics-${stageName}-dlq`);
  }
});
