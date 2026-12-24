import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

const agpl3TextSha256 = "0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0";

test("the repository has one root license file that GitHub can identify", () => {
  const licenseFiles = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^(?:licen[cs]e|copying)/i.test(entry.name))
    .map((entry) => entry.name);
  assert.deepEqual(licenseFiles, ["LICENSE"]);
});

test("LICENSE is the verbatim AGPL-3.0 text, with nothing added around it", () => {
  const digest = createHash("sha256")
    .update(readFileSync(`${root}LICENSE`))
    .digest("hex");
  assert.equal(digest, agpl3TextSha256);
});
