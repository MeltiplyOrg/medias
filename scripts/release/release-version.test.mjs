import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import {
  compareReleaseVersions,
  parseReleaseTag,
  resolveNextReleaseVersion,
} from "./release-version.mjs";

const scriptPath = path.resolve(import.meta.dirname, "release-version.mjs");

test("parseReleaseTag accepts canonical stable and beta tags and rejects malformed tags", () => {
  assert.deepEqual(parseReleaseTag("v0.1.0"), {
    beta: null,
    major: 0,
    minor: 1,
    patch: 0,
    tag: "v0.1.0",
  });
  assert.deepEqual(parseReleaseTag("v0.1.0-beta.12"), {
    beta: 12,
    major: 0,
    minor: 1,
    patch: 0,
    tag: "v0.1.0-beta.12",
  });
  for (const invalid of [
    "",
    "0.1.0",
    "v01.0.0",
    "v0.1.0-beta.0",
    "v0.1.0-beta.01",
    "v0.1.0-alpha.1",
    "v0.1.0-rc.1",
    "manual",
  ]) {
    assert.equal(parseReleaseTag(invalid), null, invalid);
  }
});

test("compareReleaseVersions orders numeric components and ranks stable above beta", () => {
  const ordered = [
    "v0.1.0-beta.1",
    "v0.1.0-beta.2",
    "v0.1.0-beta.10",
    "v0.1.0",
    "v0.1.1-beta.1",
    "v0.1.1",
    "v0.2.0-beta.1",
    "v0.10.0",
    "v1.0.0-beta.1",
    "v1.0.0",
  ];
  const parsed = [...ordered].reverse().map(parseReleaseTag);
  parsed.sort(compareReleaseVersions);
  assert.deepEqual(
    parsed.map((item) => item.tag),
    ordered,
  );
});

test("staging increments active beta series and promotes cleanly on production", () => {
  assert.deepEqual(
    resolveNextReleaseVersion({
      bump: "patch",
      environment: "staging",
      tags: ["v0.1.0-beta.1"],
    }),
    {
      bump: "patch",
      environment: "staging",
      highestBeta: "v0.1.0-beta.1",
      highestStable: null,
      prerelease: true,
      tag: "v0.1.0-beta.2",
    },
  );

  assert.deepEqual(
    resolveNextReleaseVersion({
      bump: "patch",
      environment: "production",
      tags: ["v0.1.0-beta.1", "v0.1.0-beta.2"],
    }),
    {
      bump: "patch",
      environment: "production",
      highestBeta: "v0.1.0-beta.2",
      highestStable: null,
      prerelease: false,
      tag: "v0.1.0",
    },
  );
});

test("after a stable release, staging starts the next bumped beta series and ignores older betas", () => {
  const tags = ["v0.1.0-beta.1", "v0.1.0-beta.2", "v0.1.0", "unrelated-tag"];
  assert.equal(
    resolveNextReleaseVersion({ bump: "patch", environment: "staging", tags }).tag,
    "v0.1.1-beta.1",
  );
  assert.equal(
    resolveNextReleaseVersion({ bump: "minor", environment: "staging", tags }).tag,
    "v0.2.0-beta.1",
  );
  assert.equal(
    resolveNextReleaseVersion({ bump: "major", environment: "staging", tags }).tag,
    "v1.0.0-beta.1",
  );
  assert.equal(
    resolveNextReleaseVersion({ bump: "patch", environment: "production", tags }).tag,
    "v0.1.1",
  );
});

test("explicit minor or major bump advances beyond a lower active patch beta series", () => {
  const tags = ["v0.1.0", "v0.1.1-beta.1", "v0.1.1-beta.2"];
  assert.equal(
    resolveNextReleaseVersion({ bump: "patch", environment: "staging", tags }).tag,
    "v0.1.1-beta.3",
  );
  assert.equal(
    resolveNextReleaseVersion({ bump: "minor", environment: "staging", tags }).tag,
    "v0.2.0-beta.1",
  );
  assert.equal(
    resolveNextReleaseVersion({ bump: "major", environment: "staging", tags }).tag,
    "v1.0.0-beta.1",
  );
  assert.equal(
    resolveNextReleaseVersion({ bump: "patch", environment: "production", tags }).tag,
    "v0.1.1",
  );
  assert.equal(
    resolveNextReleaseVersion({ bump: "minor", environment: "production", tags }).tag,
    "v0.2.0",
  );
});

test("handles repositories with no prior tags and validates inputs", () => {
  assert.equal(
    resolveNextReleaseVersion({ bump: "patch", environment: "staging", tags: [] }).tag,
    "v0.0.1-beta.1",
  );
  assert.equal(
    resolveNextReleaseVersion({ bump: "minor", environment: "staging", tags: [] }).tag,
    "v0.1.0-beta.1",
  );
  assert.equal(
    resolveNextReleaseVersion({ bump: "minor", environment: "production", tags: [] }).tag,
    "v0.1.0",
  );
  assert.throws(
    () => resolveNextReleaseVersion({ bump: "patch", environment: "preview", tags: [] }),
    /environment:/,
  );
  assert.throws(
    () => resolveNextReleaseVersion({ bump: "huge", environment: "staging", tags: [] }),
    /bump:/,
  );
});

test("CLI resolves tags from a real git repository", (t) => {
  const repoDir = mkdtempSync(path.join(tmpdir(), "medias-release-version-"));
  t.after(() => rmSync(repoDir, { force: true, recursive: true }));
  const git = (...args) => execFileSync("git", args, { cwd: repoDir, encoding: "utf8" });
  git("init", "-q", "-b", "master");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("commit", "--allow-empty", "-qm", "initial");
  git("tag", "v0.1.0-beta.1");
  git("tag", "v0.1.0-beta.9");
  git("tag", "v0.1.0-beta.10");

  const stagingOut = JSON.parse(
    execFileSync(
      process.execPath,
      [scriptPath, "resolve", "--environment", "staging", "--bump", "patch", "--cwd", repoDir],
      { encoding: "utf8" },
    ),
  );
  assert.equal(stagingOut.tag, "v0.1.0-beta.11");
  assert.equal(stagingOut.prerelease, true);

  const prodOut = JSON.parse(
    execFileSync(
      process.execPath,
      [scriptPath, "resolve", "--environment", "production", "--cwd", repoDir],
      { encoding: "utf8" },
    ),
  );
  assert.equal(prodOut.tag, "v0.1.0");
  assert.equal(prodOut.prerelease, false);

  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [scriptPath, "resolve", "--environment", "production", "--bmp", "minor", "--cwd", repoDir],
        { encoding: "utf8", stdio: "pipe" },
      ),
    /unknown option: --bmp/,
  );
});
