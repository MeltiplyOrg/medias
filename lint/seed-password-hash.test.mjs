import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const hashPattern = /\b[0-9a-f]{32}:[0-9a-f]{128}\b/g;

function seedPassword() {
  const source = readFileSync(join(repositoryRoot, "frontend/app/src/lib/dev-sign-in.ts"), "utf8");
  const match = /password:\s*"([^"]+)"/.exec(source);
  assert.ok(match, "dev-sign-in.ts must declare the seed password");
  return match[1];
}

function matchesPassword(hash, password) {
  const [salt, key] = hash.split(":");
  const derived = scryptSync(password.normalize("NFKC"), salt, 64, {
    N: 16384,
    maxmem: 128 * 16384 * 16 * 2,
    p: 1,
    r: 16,
  });
  return timingSafeEqual(derived, Buffer.from(key, "hex"));
}

it("embedded scrypt hashes verify against the documented seed password", () => {
  const password = seedPassword();
  const files = execFileSync("git", ["grep", "-lE", hashPattern.source], {
    cwd: repositoryRoot,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);
  assert.ok(files.length > 0, "expected embedded seed hashes");
  const stale = [];
  for (const file of files) {
    for (const hash of readFileSync(join(repositoryRoot, file), "utf8").match(hashPattern) ?? []) {
      if (!matchesPassword(hash, password)) stale.push(file);
    }
  }
  assert.deepEqual([...new Set(stale)], []);
});
