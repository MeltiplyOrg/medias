import http from "k6/http";
import { check } from "k6";
import { Rate } from "k6/metrics";
import exec from "k6/execution";

import {
  analyticsPaths,
  postDetailPaths,
  performanceReferenceTime,
  postListPaths,
  queueDetailPaths,
  queueListPaths,
  workspaceId,
  workspacePaths,
} from "./perf-paths.js";

const baseUrl = (__ENV.BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const alphaToken = (__ENV.K6_ALPHA_JWT || __ENV.K6_AUTH_TOKEN || "").trim();
const betaToken = (__ENV.K6_BETA_JWT || __ENV.K6_AUTH_TOKEN || "").trim();
const duration = __ENV.MEDIAS_K6_DURATION || "45s";
const workspaceRate = Number(__ENV.MEDIAS_K6_WORKSPACE_RATE || "5");
const postsRate = Number(__ENV.MEDIAS_K6_POSTS_RATE || "4");
const analyticsRate = Number(__ENV.MEDIAS_K6_ANALYTICS_RATE || "3");

if (!alphaToken || !betaToken) {
  throw new Error("K6_ALPHA_JWT and K6_BETA_JWT are required for hot endpoint measurement");
}

const endpointNames = [
  "analytics_dashboard",
  "analytics_posts",
  "analytics_summary",
  "brand_profiles",
  "platform_capabilities",
  "platforms",
  "post_detail",
  "posts_list",
  "queue_detail",
  "queues_list",
  "users_me",
];
const endpointErrors = Object.fromEntries(
  endpointNames.map((name) => [name, new Rate(`medias_${name}_errors`)]),
);

const expected = http.expectedStatuses(200);
const listPaths = postListPaths();
const detailPaths = postDetailPaths();
const queues = queueListPaths();
const queueDetails = queueDetailPaths();
const analytics = analyticsPaths(performanceReferenceTime);

function scenario(rate, execName) {
  return {
    exec: execName,
    duration,
    executor: "constant-arrival-rate",
    gracefulStop: "10s",
    maxVUs: Math.max(12, rate * 4),
    preAllocatedVUs: Math.max(4, rate),
    rate,
    timeUnit: "1s",
  };
}

export const options = {
  summaryTrendStats: ["count", "min", "med", "p(95)", "p(99)", "max"],
  scenarios: {
    analytics_reads: scenario(analyticsRate, "analyticsReads"),
    posts_reads: scenario(postsRate, "postsReads"),
    workspace_reads: scenario(workspaceRate, "workspaceReads"),
  },
  thresholds: Object.fromEntries([
    ["checks", ["rate>0.99"]],
    ["http_req_failed", ["rate<0.01"]],
    ...endpointNames.flatMap((name) => [
      [`http_req_duration{name:${name}}`, ["p(99)<10000"]],
      [`medias_${name}_errors`, ["rate<0.01"]],
    ]),
  ]),
};

function iterationNumber() {
  return exec.scenario.iterationInTest;
}

function tokenFor(iteration) {
  return iteration % 3 === 2 ? betaToken : alphaToken;
}

function get(path, name, iteration) {
  const response = http.get(`${baseUrl}${path}`, {
    headers: {
      Authorization: `Bearer ${tokenFor(iteration)}`,
      "X-Workspace-ID": workspaceId,
    },
    responseCallback: expected,
    tags: { name },
    timeout: "10s",
  });
  const ok = check(response, {
    [`${name} status 200`]: (result) => result.status === 200,
    [`${name} json`]: (result) =>
      (result.headers["Content-Type"] || "").includes("application/json"),
  });
  endpointErrors[name].add(!ok);
  return response;
}

export function workspaceReads() {
  const iteration = iterationNumber();
  const endpoint = workspacePaths[iteration % workspacePaths.length];
  const names = ["users_me", "brand_profiles", "platforms", "platform_capabilities"];
  get(endpoint, names[iteration % workspacePaths.length], iteration);
}

export function postsReads() {
  const iteration = iterationNumber();
  const lane = iteration % 4;
  if (lane === 0) {
    get(listPaths[iteration % listPaths.length], "posts_list", iteration);
  } else if (lane === 1) {
    get(detailPaths[iteration % detailPaths.length], "post_detail", iteration);
  } else if (lane === 2) {
    get(queues[iteration % queues.length], "queues_list", iteration);
  } else {
    get(queueDetails[iteration % queueDetails.length], "queue_detail", iteration);
  }
}

export function analyticsReads() {
  const iteration = iterationNumber();
  const lane = iteration % 3;
  if (lane === 0) {
    get(analytics.summary[iteration % analytics.summary.length], "analytics_summary", iteration);
  } else if (lane === 1) {
    get(analytics.dashboard[iteration % analytics.dashboard.length], "analytics_dashboard", iteration);
  } else {
    get(analytics.posts[iteration % analytics.posts.length], "analytics_posts", iteration);
  }
}

function metric(data, name) {
  return data.metrics[`http_req_duration{name:${name}}`]?.values ?? {};
}

function endpoint(data, name) {
  const durationValues = metric(data, name);
  return {
    count: durationValues.count ?? 0,
    errors: data.metrics[`medias_${name}_errors`]?.values.rate ?? null,
    p50: durationValues.med ?? null,
    p95: durationValues["p(95)"] ?? null,
    p99: durationValues["p(99)"] ?? null,
  };
}

export function handleSummary(data) {
  const aggregate = data.metrics.http_req_duration?.values ?? {};
  const summary = {
    aggregate: {
      count: aggregate.count ?? 0,
      errors: data.metrics.http_req_failed?.values.rate ?? null,
      p50: aggregate.med ?? null,
      p95: aggregate["p(95)"] ?? null,
      p99: aggregate["p(99)"] ?? null,
    },
    checks_rate: data.metrics.checks?.values.rate ?? null,
    endpoints: Object.fromEntries(endpointNames.map((name) => [name, endpoint(data, name)])),
    iterations: data.metrics.iterations?.values.count ?? 0,
    scenario: "hot",
  };
  return { stdout: `${JSON.stringify({ medias_k6_summary: summary }, null, 2)}\n` };
}
