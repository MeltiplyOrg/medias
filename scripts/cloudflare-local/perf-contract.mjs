import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { z } from "zod";

import {
  analyticsPathEntries,
  badInputContractPaths,
  performanceReferenceTime,
  staticContractPaths,
  workspaceId,
} from "./k6/perf-paths.js";

const args = process.argv.slice(2);
const snapshotOption = args.indexOf("--snapshot");
const snapshotPath =
  snapshotOption >= 0
    ? resolve(args[snapshotOption + 1])
    : resolve(import.meta.dirname, "perf-contract.snapshot.json");
const mode = args[0];
const baseUrlOption = args.indexOf("--base-url");
const originOption = args.indexOf("--origin");
const baseUrl = (baseUrlOption >= 0 ? args[baseUrlOption + 1] : "http://127.0.0.1:8787").replace(
  /\/$/,
  "",
);
const authOrigin = originOption >= 0 ? args[originOption + 1] : baseUrl;

if (!["capture", "check"].includes(mode)) {
  console.error("usage: perf-contract.mjs capture|check [--base-url URL] [--origin URL] [--snapshot PATH]");
  process.exit(2);
}

async function signIn(email) {
  const signInResponse = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    body: JSON.stringify({ email, password: "MediasLocal1!" }),
    headers: { "content-type": "application/json", Origin: authOrigin },
    method: "POST",
  });
  assert.equal(signInResponse.status, 200, `${email} sign-in status`);
  const cookie = signInResponse.headers.get("set-cookie")?.split(";", 1)[0];
  assert.ok(cookie, `${email} session cookie`);
  const sessionResponse = await fetch(`${baseUrl}/api/auth/get-session`, {
    headers: { cookie },
  });
  assert.equal(sessionResponse.status, 200, `${email} session status`);
  const jwt = sessionResponse.headers.get("set-auth-jwt");
  assert.ok(jwt, `${email} JWT`);
  return jwt;
}

function canonicalizeBody(value, identifiers = { dates: new Map(), uuids: new Map() }) {
  if (Array.isArray(value)) {
    return value.map((entry) => canonicalizeBody(entry, identifiers));
  }
  if (value instanceof Object && !Array.isArray(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, canonicalizeBody(entry, identifiers)]),
    );
  }
  if (!z.string().safeParse(value).success) return value;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)) {
    const values = identifiers.dates;
    if (!values.has(value)) values.set(value, `<date-time:${values.size + 1}>`);
    return values.get(value);
  }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    const values = identifiers.uuids;
    if (!values.has(value)) values.set(value, `<uuid:${values.size + 1}>`);
    return values.get(value);
  }
  return value;
}

function canonicalHeaders(headers) {
  const result = {};
  for (const name of [
    "allow",
    "cache-control",
    "content-type",
    "etag",
    "idempotency-replayed",
    "retry-after",
  ]) {
    const value = headers.get(name);
    if (value !== null) result[name] = name === "etag" ? "<etag>" : value;
  }
  return result;
}

async function requestCase(path, token) {
  const headers = token
    ? { Authorization: `Bearer ${token}`, "X-Workspace-ID": workspaceId }
    : {};
  const response = await fetch(`${baseUrl}${path}`, { headers });
  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = canonicalizeBody(z.json().parse(JSON.parse(text)));
    } catch {
      body = text;
    }
  }
  return {
    body,
    headers: canonicalHeaders(response.headers),
    status: response.status,
  };
}

function stableAnalyticsPath(entry) {
  const match = /^analytics-window-(\d+)d-end-offset-(\d+)h$/.exec(entry.key);
  assert.ok(match, `invalid analytics window key ${entry.key}`);
  return entry.path
    .replace(/([?&]start=)[^&]+/, `$1window-${match[1]}d`)
    .replace(/([?&]end=)[^&]+/, `$1end-offset-${match[2]}h`);
}

function analyticsContractEntries(now = performanceReferenceTime) {
  const generated = analyticsPathEntries(now);
  return [
    ...generated.summary.slice(0, 6),
    ...generated.dashboard.slice(0, 6),
    ...generated.posts.slice(0, 6),
  ].map((entry) => ({ ...entry, contractPath: stableAnalyticsPath(entry) }));
}

function caseName(user, path) {
  return `${user} GET ${path}`;
}

function diff(left, right, path = "") {
  if (Object.is(left, right)) return null;
  if (
    !left ||
    !right ||
    !(left instanceof Object) ||
    !(right instanceof Object) ||
    Array.isArray(left) !== Array.isArray(right)
  ) {
    return { actual: right, expected: left, path };
  }
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of [...keys].sort()) {
    const found = diff(left[key], right[key], path ? `${path}.${key}` : key);
    if (found) return found;
  }
  return null;
}

const alpha = await signIn("alpha@medias.local");
const beta = await signIn("beta@medias.local");
const analyticsEntries = analyticsContractEntries();
const validRequests = [
  ...staticContractPaths.map((path) => ({ contractPath: path, path })),
  ...analyticsEntries.map((entry) => ({ contractPath: entry.contractPath, path: entry.path })),
];
const requests = [];
for (const request of validRequests) requests.push({ ...request, token: alpha, user: "alpha" });
for (const request of validRequests) requests.push({ ...request, token: beta, user: "beta" });
for (const request of validRequests) requests.push({ ...request, token: null, user: "anonymous" });
for (const path of badInputContractPaths)
  requests.push({ contractPath: path, path, token: alpha, user: "bad-input" });

const cases = {};
for (const request of requests) {
  const name = caseName(request.user, request.contractPath);
  assert.equal(cases[name], undefined, `duplicate contract case ${name}`);
  cases[name] = await requestCase(request.path, request.token);
}
const current = { cases, format: 1 };

if (mode === "capture") {
  await writeFile(snapshotPath, `${JSON.stringify(current, null, 2)}\n`, { mode: 0o600 });
  console.log(`captured ${Object.keys(cases).length} contract cases at ${snapshotPath}`);
} else {
  const recorded = JSON.parse(await readFile(snapshotPath, "utf8"));
  assert.equal(current.format, recorded.format, "contract lock format");
  const legacyEntries = analyticsContractEntries(performanceReferenceTime);
  const legacyNames = new Map(
    legacyEntries.map((entry) => [entry.path, entry.contractPath]),
  );
  const expected = { cases: {}, format: recorded.format };
  for (const [name, value] of Object.entries(recorded.cases)) {
    const separator = name.indexOf(" GET ");
    const user = separator >= 0 ? name.slice(0, separator) : null;
    const path = separator >= 0 ? name.slice(separator + 5) : null;
    const canonicalPath = path === null ? null : (legacyNames.get(path) ?? path);
    expected.cases[path === null ? name : caseName(user, canonicalPath)] = {
      ...value,
      headers: Object.fromEntries(
        Object.entries(value.headers ?? {}).map(([header, headerValue]) => [
          header,
          header === "etag" ? "<etag>" : headerValue,
        ]),
      ),
    };
  }
  const missing = [];
  const mismatches = [];
  for (const [name, expectedCase] of Object.entries(expected.cases)) {
    const actualCase = current.cases[name];
    if (!actualCase) {
      missing.push(name);
      continue;
    }
    const difference = diff(expectedCase, actualCase);
    if (difference) {
      mismatches.push(
        `${name} at ${difference.path}: expected ${JSON.stringify(difference.expected)}, got ${JSON.stringify(difference.actual)}`,
      );
    }
  }
  const extra = Object.keys(current.cases).filter((name) => !(name in expected.cases));
  if (missing.length || mismatches.length || extra.length) {
    for (const line of [
      ...missing.map((name) => `missing case ${name}`),
      ...mismatches.slice(0, 20),
      ...extra.map((name) => `unexpected case ${name}`),
    ]) {
      console.error(line);
    }
    process.exit(1);
  }
  console.log(`contract lock passed: ${Object.keys(cases).length} cases`);
}
