#!/usr/bin/env node
// Loads one GitHub environment's variables and secrets from a local env
// file without printing any value. Secrets are passed to `gh secret set`
// on stdin (never in argv); variables are non-secret and use --body.
// CLOUDFLARE_API_TOKEN is refused: the credentials stack mints it into the
// environment itself, so it must never be hand-loaded from a file.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const requiredVariables = [
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_ZONE_ID",
  "MEDIAS_APP_URL",
  "MEDIAS_NEON_PROJECT_ID",
  "MEDIAS_NEON_BRANCH_ID",
];

export const requiredSecrets = [
  "NEON_API_KEY",
  "MEDIAS_AUTHENTICATED_DATABASE_URL",
  "MEDIAS_SYSTEM_DATABASE_URL",
  "BETTER_AUTH_SECRET",
  "AUTH_SETUP_SECRET",
  "TOKEN_ENCRYPTION_KEY",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
];

const optionalVariables = [
  "MEDIAS_FRONTEND_APP_URL",
  "MEDIAS_PUBLIC_SITE_URL",
  "MEDIAS_MAIL_FROM_ADDRESS",
  "MEDIAS_MAIL_FROM_NAME",
  "MEDIAS_OBJECT_STORAGE_PROVIDER",
  "MEDIAS_S3_BUCKET",
  "MEDIAS_S3_ENDPOINT",
  "MEDIAS_S3_FORCE_PATH_STYLE",
  "MEDIAS_S3_REGION",
  "MEDIAS_REPORTING_FORCED_OFF",
  "MEDIAS_REPORTING_POSTHOG_HOST",
  "MEDIAS_TIKTOK_MEDIA_URL_PREFIX",
  "MEDIAS_ALLOWED_ORIGINS",
  "MEDIAS_R2_JURISDICTION",
  "MEDIAS_R2_LOCATION_HINT",
  "MEDIAS_PROTECTED_APP_HOSTNAMES",
  "MEDIAS_RATE_LIMIT_REQUESTS_PER_MINUTE",
  "MEDIAS_PROVIDER_MEDIA_CACHE_SNIPPET",
  "MEDIAS_MANAGE_ZONE_SECURITY",
  "MEDIAS_MANAGED_WAF_RULESET_ID",
  "MEDIAS_OPERATOR_ACCESS_ENABLED",
  "MEDIAS_OPERATOR_HOSTNAME",
  "MEDIAS_OPERATOR_EMAIL_DOMAINS",
  "MEDIAS_OPERATOR_ACCESS_TAGS",
  "FACEBOOK_LIVE_ACCEPTED",
  "INSTAGRAM_LIVE_ACCEPTED",
  "INSTAGRAM_ENGAGEMENT_LIVE_ACCEPTED",
  "THREADS_LIVE_ACCEPTED",
  "THREADS_ENGAGEMENT_LIVE_ACCEPTED",
  "TIKTOK_LIVE_ACCEPTED",
  "YOUTUBE_LIVE_ACCEPTED",
  "FACEBOOK_CLIENT_ID",
  "INSTAGRAM_CLIENT_ID",
  "THREADS_CLIENT_ID",
  "TIKTOK_CLIENT_KEY",
  "YOUTUBE_SHORTS_CLIENT_ID",
];

const optionalSecrets = [
  "MEDIAS_REPORTING_POSTHOG_PROJECT_TOKEN",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "FACEBOOK_CLIENT_SECRET",
  "INSTAGRAM_CLIENT_SECRET",
  "THREADS_CLIENT_SECRET",
  "TIKTOK_CLIENT_SECRET",
  "YOUTUBE_SHORTS_CLIENT_SECRET",
];

const knownVariables = new Set([...requiredVariables, ...optionalVariables]);
const knownSecrets = new Set([...requiredSecrets, ...optionalSecrets]);
const forbiddenKeys = new Set(["CLOUDFLARE_API_TOKEN"]);

export function parseEnvFile(content) {
  const values = new Map();
  for (const [index, rawLine] of content.split("\n").entries()) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) {
      throw new TypeError(`env file line ${index + 1} is not KEY=VALUE (value not shown)`);
    }
    const [, name, rawValue] = match;
    let value = rawValue.trim();
    const quoted = value.match(/^("([^"]*)"|'([^']*)')$/);
    if (quoted) value = quoted[2] ?? quoted[3] ?? "";
    values.set(name, value);
  }
  return values;
}

export function classifyEnvironment(values) {
  const present = (name) => (values.get(name) ?? "").trim() !== "";
  return {
    forbidden: [...forbiddenKeys].filter((name) => values.has(name)),
    missingRequired: [
      ...requiredVariables.filter((name) => !present(name)),
      ...requiredSecrets.filter((name) => !present(name)),
    ],
    unknown: [...values.keys()].filter(
      (name) => !knownVariables.has(name) && !knownSecrets.has(name) && !forbiddenKeys.has(name),
    ),
    variables: [...knownVariables].filter((name) => present(name)),
    secrets: [...knownSecrets].filter((name) => present(name)),
  };
}

function defaultRunGh(args, { input } = {}) {
  const result = spawnSync("gh", args, { encoding: "utf8", input });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    // gh's own stderr names the variable/secret, never its value.
    throw new Error(`gh ${args[0]} ${args[1]} failed: ${(result.stderr ?? "").trim()}`);
  }
  return result;
}

export async function loadEnvironment({
  confirmProduction = false,
  dryRun = false,
  environment,
  file,
  runGh = defaultRunGh,
  warn = (message) => console.error(message),
}) {
  if (environment !== "staging" && environment !== "production") {
    throw new TypeError("environment must be staging or production");
  }
  if (environment === "production" && !confirmProduction) {
    throw new TypeError(
      "loading into production requires --confirm-production in addition to --env production",
    );
  }
  const values = parseEnvFile(await readFile(file, "utf8"));
  const classified = classifyEnvironment(values);
  if (classified.forbidden.length > 0) {
    throw new TypeError(
      `${classified.forbidden.join(", ")} must not be loaded from a file: the credentials stack mints it into the environment`,
    );
  }
  if (classified.missingRequired.length > 0) {
    throw new TypeError(
      `missing required values: ${classified.missingRequired.join(", ")} (names only; fill them in ${file})`,
    );
  }
  if (classified.unknown.length > 0) {
    warn(`warning: ignoring unknown names in ${file}: ${classified.unknown.join(", ")}`);
  }
  if (!dryRun) {
    for (const name of classified.variables) {
      runGh(["variable", "set", name, "--env", environment, "--body", values.get(name)]);
    }
    for (const name of classified.secrets) {
      runGh(["secret", "set", name, "--env", environment], { input: values.get(name) });
    }
  }
  return {
    dryRun,
    environment,
    secretNames: classified.secrets,
    variableNames: classified.variables,
  };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const args = process.argv.slice(2);
  const valueOf = (name) => {
    const index = args.indexOf(name);
    return index === -1 ? undefined : args[index + 1];
  };
  const environment = valueOf("--env") ?? "staging";
  const file = valueOf("--file") ?? `.env.${environment}.local`;
  try {
    const result = await loadEnvironment({
      confirmProduction: args.includes("--confirm-production"),
      dryRun: args.includes("--dry-run"),
      environment,
      file,
    });
    console.log(
      JSON.stringify({
        dryRun: result.dryRun,
        environment: result.environment,
        secrets: result.secretNames,
        status: result.dryRun ? "validated" : "loaded",
        variables: result.variableNames,
      }),
    );
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : "load-environment failed");
    process.exitCode = 1;
  }
}
