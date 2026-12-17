#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

const releaseTagPattern = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-beta\.([1-9]\d*))?$/;
const resolveInputSchema = z.object({
  bump: z.enum(["patch", "minor", "major"]).default("patch"),
  environment: z.enum(["staging", "production"]),
  tags: z.array(z.string()),
});

export function parseReleaseTag(tag) {
  const parsed = z.string().safeParse(tag);
  if (!parsed.success) return null;
  const trimmed = parsed.data.trim();
  const match = releaseTagPattern.exec(trimmed);
  if (!match) return null;
  const [, majorText, minorText, patchText, betaText] = match;
  return Object.freeze({
    beta: betaText === undefined ? null : Number(betaText),
    major: Number(majorText),
    minor: Number(minorText),
    patch: Number(patchText),
    tag: trimmed,
  });
}

function compareBase(left, right) {
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  return left.patch - right.patch;
}

export function compareReleaseVersions(left, right) {
  const baseOrder = compareBase(left, right);
  if (baseOrder !== 0) return baseOrder;
  if (left.beta === null && right.beta === null) return 0;
  if (left.beta === null) return 1;
  if (right.beta === null) return -1;
  return left.beta - right.beta;
}

function bumpBase(base, bump) {
  if (bump === "major") return { major: base.major + 1, minor: 0, patch: 0 };
  if (bump === "minor") return { major: base.major, minor: base.minor + 1, patch: 0 };
  return { major: base.major, minor: base.minor, patch: base.patch + 1 };
}

function formatReleaseTag({ beta, major, minor, patch }) {
  return beta === null ? `v${major}.${minor}.${patch}` : `v${major}.${minor}.${patch}-beta.${beta}`;
}

function collectReleaseTags(tags) {
  const parsed = [];
  const existingTags = new Set();
  for (const rawTag of tags) {
    const version = parseReleaseTag(rawTag);
    if (!version) continue;
    parsed.push(version);
    existingTags.add(version.tag);
  }
  parsed.sort(compareReleaseVersions);
  return { existingTags, parsed };
}

function findLatestReleaseTags(parsed) {
  let highestStable = null;
  for (const version of parsed) {
    if (version.beta === null) highestStable = version;
  }
  let highestBeta = null;
  for (const version of parsed) {
    if (version.beta === null) continue;
    if (!highestStable || compareBase(version, highestStable) > 0) {
      highestBeta = version;
    }
  }
  return { highestBeta, highestStable };
}

function highestBetaNumberForBase(parsed, targetBase) {
  let highest = 0;
  for (const version of parsed) {
    if (version.beta !== null && compareBase(version, targetBase) === 0) {
      highest = Math.max(highest, version.beta);
    }
  }
  return highest;
}

export function resolveNextReleaseVersion(input) {
  const validated = resolveInputSchema.safeParse(input);
  if (!validated.success) {
    const issue = validated.error.issues[0];
    const location = issue?.path.join(".") || "input";
    throw new TypeError(`${location}: ${issue?.message ?? "invalid release version input"}`);
  }
  const { bump, environment, tags } = validated.data;
  const { existingTags, parsed } = collectReleaseTags(tags);
  const { highestBeta, highestStable } = findLatestReleaseTags(parsed);
  const bumpedBase = bumpBase(highestStable ?? { major: 0, minor: 0, patch: 0 }, bump);
  const targetBase =
    highestBeta && compareBase(bumpedBase, highestBeta) <= 0
      ? { major: highestBeta.major, minor: highestBeta.minor, patch: highestBeta.patch }
      : bumpedBase;

  const prerelease = environment === "staging";
  const beta = prerelease ? highestBetaNumberForBase(parsed, targetBase) + 1 : null;
  const tag = formatReleaseTag({ ...targetBase, beta });

  if (existingTags.has(tag)) {
    throw new Error(`resolved release tag ${tag} already exists`);
  }

  return Object.freeze({
    bump,
    environment,
    highestBeta: highestBeta?.tag ?? null,
    highestStable: highestStable?.tag ?? null,
    prerelease,
    tag,
  });
}

export function listRepositoryTags(cwd) {
  const output = execFileSync("git", ["tag", "--list", "v*"], {
    cwd,
    encoding: "utf8",
  });
  return output
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
}

const allowedCliOptions = new Set(["bump", "cwd", "environment"]);

function parseCliArgs(argv) {
  const [command, ...rest] = argv;
  const values = new Map();
  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    if (!argument.startsWith("--")) {
      throw new TypeError(`unexpected argument: ${argument}`);
    }
    const name = argument.slice(2);
    if (!allowedCliOptions.has(name)) {
      throw new TypeError(`unknown option: ${argument}`);
    }
    const value = rest[index + 1];
    if (!value || value.startsWith("--")) {
      throw new TypeError(`${argument} requires a value`);
    }
    if (values.has(name)) {
      throw new TypeError(`${argument} may be specified only once`);
    }
    values.set(name, value);
    index += 1;
  }
  return { command, values };
}

function main() {
  const { command, values } = parseCliArgs(process.argv.slice(2));
  if (command !== "resolve") {
    throw new TypeError(
      "usage: release-version.mjs resolve --environment <staging|production> [--bump <patch|minor|major>] [--cwd <dir>]",
    );
  }
  const cwd = path.resolve(values.get("cwd") ?? process.cwd());
  const result = resolveNextReleaseVersion({
    bump: values.get("bump") ?? "patch",
    environment: values.get("environment"),
    tags: listRepositoryTags(cwd),
  });
  console.log(JSON.stringify(result));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
