import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import pg from "pg";
import { z } from "zod";
import { JobStore } from "./jobs.mjs";
import { startControl } from "./control.mjs";
import { reportingBindings } from "./reporting.mjs";
import { startRuntime } from "./runtime.mjs";
import { recoverWorkflowInstances } from "./workflow-recovery.mjs";
import { SELFHOST_R2_S3_PATH_PREFIX } from "./r2-s3-proxy.mjs";
import { createProxyHandler } from "./proxy.mjs";

const root = resolve(import.meta.dirname, "../..");
const dist = resolve(root, "dist/selfhost");
const metadata = JSON.parse(await readFile(resolve(dist, "metadata.json"), "utf8"));
const imageReporting = JSON.parse(await readFile(resolve(dist, "reporting.json"), "utf8"));
const objectStorageProvider = z
  .enum(["r2", "s3"])
  .parse(process.env.OBJECT_STORAGE_PROVIDER || "r2");
const optionalEmail = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.email().optional(),
);
const optionalUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.url().optional(),
);
const config = z
  .object({
    SELFHOST_DATA: z.string().default("/data"),
    APP_URL: z.url(),
    SELFHOST_DB_SYSTEM_PASSWORD: z.string().min(32),
    SELFHOST_DB_AUTHENTICATED_PASSWORD: z.string().min(32),
    BETTER_AUTH_SECRET: z.string().min(32),
    AUTH_SETUP_SECRET: z.string().min(32),
    TOKEN_ENCRYPTION_KEY: z.string().min(32),
    SELFHOST_OPERATOR_SECRET: z.string().min(32),
    PROCESSOR_JOB_TOKEN: z.string().min(32),
    DEPLOYMENT_MODE: z.enum(["selfhost"]).optional(),
    ALLOW_PUBLIC_SIGN_UP: z.enum(["true", "false"]).optional(),
    MAIL_FROM_ADDRESS: optionalEmail,
    SELFHOST_SMTP_URL: optionalUrl,
    SELFHOST_REQUIRE_EMAIL_VERIFICATION: z.enum(["true", "false"]).optional(),
  })
  .parse(process.env);
const r2Credentials =
  objectStorageProvider === "r2"
    ? z
        .object({
          R2_ACCESS_KEY_ID: z.string().min(16),
          R2_SECRET_ACCESS_KEY: z.string().min(32),
        })
        .parse(process.env)
    : null;
await mkdir(config.SELFHOST_DATA, { recursive: true, mode: 0o700 });
const queuePolicies = JSON.parse(await readFile(resolve(dist, "queues.json"), "utf8"));
const queues = { ...queuePolicies };
for (const [name, policy] of Object.entries(queuePolicies))
  queues[policy.deadLetterQueue] = { deadLetter: true, source: name };
for (const name of ["schedule-hourly", "schedule-daily"]) {
  queues[name] = {
    maxBatchSize: 1,
    maxRetries: 10,
    retryDelay: 60,
    deadLetterQueue: `${name}-dlq`,
  };
  queues[`${name}-dlq`] = { deadLetter: true, source: name };
}
const jobs = new JobStore(resolve(config.SELFHOST_DATA, "jobs.sqlite"), queues);
const mailConfigured =
  config.MAIL_FROM_ADDRESS !== undefined && config.SELFHOST_SMTP_URL !== undefined;
const requireEmailVerification = config.SELFHOST_REQUIRE_EMAIL_VERIFICATION
  ? config.SELFHOST_REQUIRE_EMAIL_VERIFICATION === "true"
  : mailConfigured;
if (requireEmailVerification && !mailConfigured) {
  throw new TypeError(
    "SELFHOST_REQUIRE_EMAIL_VERIFICATION=true requires MAIL_FROM_ADDRESS and SELFHOST_SMTP_URL",
  );
}
const mail = mailConfigured ? nodemailer.createTransport(config.SELFHOST_SMTP_URL) : undefined;
if (mail) await mail.verify();
if (!mailConfigured) {
  console.log(
    JSON.stringify({
      event: "selfhost_mail_unconfigured",
      email_verification: requireEmailVerification ? "required" : "disabled",
    }),
  );
}
const address = z.union([
  z.email(),
  z.object({ email: z.email(), name: z.string().max(200).optional() }),
]);
const mailSchema = z
  .object({
    from: address,
    to: z.union([address, z.array(address).min(1).max(50)]),
    subject: z.string().max(1000),
    text: z.string().max(1000000),
    html: z.string().max(1000000),
  })
  .strict();
const enqueueSchema = z
  .object({ queue: z.string(), messages: z.array(z.unknown()).max(100) })
  .strict();
const operatorSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }).strict(),
  z
    .object({
      action: z.literal("replay-dead-letter"),
      queue: z.string().min(1),
      id: z.uuid(),
      idempotency_key: z.string().min(1).max(200),
    })
    .strict(),
]);

let dispatcherLastRunAt = null;
let dispatcherLastErrorAt = null;

function isoTimestamp(value) {
  return value === null || value === undefined ? null : new Date(value).toISOString();
}

async function processorStatus(checkedAt) {
  const port = process.env.PROCESSOR_PORT || "8082";
  try {
    const response = await fetch(`http://127.0.0.1:${port}/healthz`, {
      signal: AbortSignal.timeout(1500),
    });
    await response.arrayBuffer();
    return { status: response.ok ? "online" : "unavailable", checked_at: checkedAt };
  } catch {
    return { status: "offline", checked_at: checkedAt };
  }
}

async function runtimeOperationsStatus() {
  const checkedAt = new Date().toISOString();
  const snapshots = new Map(jobs.queueSnapshots().map((row) => [row.queue, row]));
  return {
    checked_at: checkedAt,
    dispatcher: {
      status: stopping ? "stopping" : "running",
      last_run_at: isoTimestamp(dispatcherLastRunAt),
      last_error_at: isoTimestamp(dispatcherLastErrorAt),
    },
    mail: { configured: mailConfigured },
    processor: await processorStatus(checkedAt),
    queues: Object.keys(queues).map((name) => {
      const row = snapshots.get(name);
      const config = queues[name];
      return {
        name,
        backlog_count: row?.count ?? 0,
        delayed_count: row?.delayed_count ?? 0,
        dead_letter: Boolean(config.deadLetter),
        source_queue: config.source ?? null,
        oldest_message_at: isoTimestamp(row?.oldest_created),
        max_attempts: row?.max_attempts ?? 0,
      };
    }),
    schedules: jobs.scheduleDeliveries().map((row) => ({
      name: row.name,
      cron: row.cron,
      scheduled_at: isoTimestamp(row.scheduled_time),
      delivered_at: isoTimestamp(row.delivered),
      outcome: row.outcome,
    })),
    dead_letters: jobs.deadLetterItems(50).map(({ created, ...row }) => ({
      ...row,
      created_at: isoTimestamp(created),
    })),
  };
}

async function host(request) {
  try {
    const path = new URL(request.url).pathname;
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const body = await request.text();
    if (Buffer.byteLength(body) > 2100000) return new Response(null, { status: 413 });
    const payload = JSON.parse(body);
    if (path === "/queue") {
      const batch = enqueueSchema.parse(payload);
      jobs.enqueue(batch.queue, batch.messages);
      return Response.json({ committed: true });
    }
    if (path === "/operator") {
      const command = operatorSchema.parse(payload);
      if (command.action === "status") return Response.json(await runtimeOperationsStatus());
      return Response.json({
        replayed: jobs.replayJob(command.queue, command.id, command.idempotency_key),
      });
    }
    if (path === "/mail") {
      if (!mail) return new Response(null, { status: 503 });
      const message = mailSchema.parse(payload);
      const from = typeof message.from === "string" ? message.from : message.from.email;
      if (from !== config.MAIL_FROM_ADDRESS) return new Response(null, { status: 403 });
      const smtpAddress = (value) =>
        typeof value === "string" ? value : { address: value.email, name: value.name ?? "" };
      const receipt = await mail.sendMail({
        ...message,
        from: smtpAddress(message.from),
        to: Array.isArray(message.to) ? message.to.map(smtpAddress) : smtpAddress(message.to),
        disableFileAccess: true,
        disableUrlAccess: true,
      });
      if (receipt.rejected?.length || !receipt.messageId)
        throw new Error("SMTP recipient rejected");
      return Response.json({ messageId: receipt.messageId });
    }
    return new Response(null, { status: 404 });
  } catch {
    console.error(JSON.stringify({ event: "selfhost_binding_failed" }));
    return new Response(null, { status: 503 });
  }
}

const bindings = {
  DEPLOYMENT_MODE: config.DEPLOYMENT_MODE ?? "selfhost",
  ...(config.ALLOW_PUBLIC_SIGN_UP ? { ALLOW_PUBLIC_SIGN_UP: config.ALLOW_PUBLIC_SIGN_UP } : {}),
  ENVIRONMENT: "selfhost",
  DATABASE_POOL_MODE: "request",
  VERSION: process.env.VERSION || "selfhost",
  APP_URL: new URL(config.APP_URL).origin,
  BETTER_AUTH_JWKS_URL: "http://127.0.0.1:8080/api/auth/jwks",
  OPERATOR_HOSTNAME: new URL(config.APP_URL).hostname,
  BETTER_AUTH_SECRET: config.BETTER_AUTH_SECRET,
  AUTH_SETUP_SECRET: config.AUTH_SETUP_SECRET,
  TOKEN_ENCRYPTION_KEY: config.TOKEN_ENCRYPTION_KEY,
  SELFHOST_OPERATOR_SECRET: config.SELFHOST_OPERATOR_SECRET,
  PROCESSOR_JOB_TOKEN: config.PROCESSOR_JOB_TOKEN,
  ...(r2Credentials ?? {}),
  R2_ACCOUNT_ID: "selfhost",
  R2_BUCKET_NAME: "meltiply-assets",
  R2_ENDPOINT: new URL(config.APP_URL).origin,
  R2_ENDPOINT_PATH_PREFIX: SELFHOST_R2_S3_PATH_PREFIX,
  ...(mailConfigured
    ? {
        MAIL_FROM_ADDRESS: config.MAIL_FROM_ADDRESS,
        MAIL_FROM_NAME: process.env.MAIL_FROM_NAME || "Meltiply",
      }
    : {}),
  REQUIRE_EMAIL_VERIFICATION: requireEmailVerification ? "true" : "false",
};
for (const name of [
  "FACEBOOK_CLIENT_ID",
  "FACEBOOK_CLIENT_SECRET",
  "FACEBOOK_LIVE_ACCEPTED",
  "INSTAGRAM_CLIENT_ID",
  "INSTAGRAM_CLIENT_SECRET",
  "INSTAGRAM_LIVE_ACCEPTED",
  "INSTAGRAM_ENGAGEMENT_LIVE_ACCEPTED",
  "THREADS_CLIENT_ID",
  "THREADS_CLIENT_SECRET",
  "THREADS_LIVE_ACCEPTED",
  "THREADS_ENGAGEMENT_LIVE_ACCEPTED",
  "TIKTOK_CLIENT_KEY",
  "TIKTOK_CLIENT_SECRET",
  "TIKTOK_LIVE_ACCEPTED",
  "TIKTOK_MEDIA_URL_PREFIX",
  "YOUTUBE_SHORTS_CLIENT_ID",
  "YOUTUBE_SHORTS_CLIENT_SECRET",
  "YOUTUBE_LIVE_ACCEPTED",
  "POLAR_ACCESS_TOKEN",
  "POLAR_WEBHOOK_SECRET",
  "POLAR_ENV",
  "LOG_SAMPLE_RATE",
  "RECURRING_COMMENTS_ENABLED",
  "PUBLISH_BATCH_CONCURRENCY",
  "REPORTING_FORCED_OFF",
]) {
  if (process.env[name]) bindings[name] = process.env[name];
}
Object.assign(bindings, reportingBindings(imageReporting, process.env));
bindings.DEPLOYMENT_CATEGORY = "selfhosted";

if (objectStorageProvider === "s3") {
  z.object({
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_BUCKET: z.string().min(1),
    S3_ENDPOINT: z.url(),
    S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
  }).parse(process.env);
}
bindings.OBJECT_STORAGE_PROVIDER = objectStorageProvider;
for (const name of [
  "S3_ACCESS_KEY_ID",
  "S3_BUCKET",
  "S3_ENDPOINT",
  "S3_FORCE_PATH_STYLE",
  "S3_REGION",
  "S3_SECRET_ACCESS_KEY",
]) {
  if (process.env[name]) bindings[name] = process.env[name];
}
const bundledR2 = r2Credentials
  ? {
      ASSETS: {
        id: "meltiply-assets",
        s3Credentials: {
          accessKeyId: r2Credentials.R2_ACCESS_KEY_ID,
          secretAccessKey: r2Credentials.R2_SECRET_ACCESS_KEY,
        },
      },
    }
  : null;
function databaseUrl(role, password) {
  const url = new URL("postgresql://postgres:5432/meltiply");
  url.username = role;
  url.password = password;
  return url.href;
}
function diagnosticBindings() {
  const granted = {};
  for (const name of [
    "ENVIRONMENT",
    "OBJECT_STORAGE_PROVIDER",
    "R2_ACCESS_KEY_ID",
    "R2_ACCOUNT_ID",
    "R2_BUCKET_NAME",
    "R2_ENDPOINT",
    "R2_ENDPOINT_PATH_PREFIX",
    "R2_SECRET_ACCESS_KEY",
    "S3_ACCESS_KEY_ID",
    "S3_BUCKET",
    "S3_ENDPOINT",
    "S3_FORCE_PATH_STYLE",
    "S3_REGION",
    "S3_SECRET_ACCESS_KEY",
    "VERSION",
  ]) {
    if (bindings[name]) granted[name] = bindings[name];
  }
  return granted;
}

function workerBindings(name) {
  if (name === "api") return bindings;
  if (name === "automation") {
    return r2Credentials ? { ...bindings, R2_ENDPOINT: "http://127.0.0.1:8080" } : bindings;
  }
  if (name === "diagnostics") return diagnosticBindings();
  return { ENVIRONMENT: bindings.ENVIRONMENT, VERSION: bindings.VERSION };
}

const proxySecret = randomBytes(32).toString("hex");
const runtime = await startRuntime({
  dist,
  metadata,
  dataDirectory: config.SELFHOST_DATA,
  appHostname: new URL(config.APP_URL).hostname,
  proxySecret,
  workerBindings,
  bundledR2,
  databaseUrls: {
    system: databaseUrl("meltiply_system", config.SELFHOST_DB_SYSTEM_PASSWORD),
    authenticated: databaseUrl("meltiply_rls", config.SELFHOST_DB_AUTHENTICATED_PASSWORD),
  },
  mailConfigured,
  queuePolicies,
  host,
});
const systemDatabaseUrl = databaseUrl("meltiply_system", config.SELFHOST_DB_SYSTEM_PASSWORD);
const control = await startControl(
  runtime.diagnostics,
  jobs,
  queuePolicies,
  config.SELFHOST_OPERATOR_SECRET,
  systemDatabaseUrl,
  runtime.api,
);
let stopping = false;

async function recoverWorkflows() {
  const client = new pg.Client({ connectionString: systemDatabaseUrl });
  await client.connect();
  try {
    return await recoverWorkflowInstances(client, runtime.diagnostics);
  } finally {
    await client.end();
  }
}
let workflowRecovery;
try {
  workflowRecovery = await recoverWorkflows();
} catch (error) {
  workflowRecovery = { error: error instanceof Error ? error.message : "recovery failed" };
}
console.log(
  JSON.stringify({
    event: "selfhost_workflow_recovery",
    recovered: workflowRecovery.recovered ?? 0,
    failures: workflowRecovery.instances?.filter((instance) => instance.outcome === "failed") ?? [],
    ...(workflowRecovery.error ? { error: workflowRecovery.error } : {}),
  }),
);

async function dispatch() {
  while (!stopping) {
    jobs.schedule("schedule-hourly", 3600000, "0 * * * *");
    jobs.schedule("schedule-daily", 86400000, "0 0 * * *");
    for (const name of Object.keys(queues)) {
      if (stopping) break;
      const rows = jobs.claim(name);
      if (!rows.length) continue;
      let result;
      try {
        const command = name.startsWith("schedule-")
          ? { action: "schedule", ...rows[0].body }
          : { action: "deliver", queue: name, rows, metrics: jobs.metrics(name) };
        const response = await runtime.automation.fetch("http://automation/internal", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(command),
        });
        if (!response.ok) throw new Error("Internal dispatch failed");
        result = await response.json();
      } catch {
        dispatcherLastErrorAt = Date.now();
        console.error(JSON.stringify({ event: "selfhost_dispatch_failed", queue: name }));
        result = { outcome: "exception" };
      }
      jobs.settle(name, rows, result);
    }
    dispatcherLastRunAt = Date.now();
    await delay(250);
  }
}

function listener(trustedIngress) {
  return createServer((incoming, outgoing) => {
    void proxyRequest(incoming, outgoing, { trustedIngress });
  });
}

async function listen(server, port) {
  const listening = Promise.withResolvers();
  server.once("error", listening.reject);
  server.listen(port, "0.0.0.0", listening.resolve);
  await listening.promise;
}

const proxyRequest = createProxyHandler({
  appUrl: config.APP_URL,
  objectStorage: {
    objectStorageProvider,
    s3Bucket: process.env.S3_BUCKET,
    s3Endpoint: process.env.S3_ENDPOINT,
    s3ForcePathStyle: process.env.S3_FORCE_PATH_STYLE,
  },
  proxySecret,
  r2Credentials,
  runtime,
});
const appServer = listener();
const cloudflareIngressServer = listener("cloudflare");
const proxyIngressServer = listener("proxy");
await listen(appServer, 8080);
await listen(cloudflareIngressServer, 8081);
await listen(proxyIngressServer, 8083);
const dispatching = dispatch();
async function watchDispatch() {
  try {
    await dispatching;
  } catch (error) {
    console.error(error);
    void shutdown(1);
  }
}
void watchDispatch();
console.log(JSON.stringify({ event: "selfhost_ready", runtime: "workerd" }));

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  appServer.close();
  cloudflareIngressServer.close();
  proxyIngressServer.close();
  control.close();
  await dispatching.catch(() => {});
  await runtime.dispose();
  jobs.close();
  mail?.close();
  process.exitCode = code;
}
process.once("SIGTERM", () => {
  void shutdown();
});
process.once("SIGINT", () => {
  void shutdown();
});
