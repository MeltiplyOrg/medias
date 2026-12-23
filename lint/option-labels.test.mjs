import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const appSource = fileURLToPath(new URL("../frontend/app/src/", import.meta.url));

const sources = readdirSync(appSource, { recursive: true })
  .filter((path) => /\.tsx$/.test(path) && !/\.test\.tsx$|^test[/\\]|^preview[/\\]|devbox/.test(path))
  .map((path) => ({ path, code: readFileSync(join(appSource, path), "utf8") }));

function rawOptionLabels(files) {
  return files
    .filter((file) => /\[\s*(\w+)\s*,\s*\1\s*\]\s*as const/.test(file.code))
    .map((file) => file.path);
}

test("an option that shows its API value as the label is reported", () => {
  const raw = { path: "raw.tsx", code: "options.map((value) => [value, value] as const)" };
  const named = { path: "named.tsx", code: "options.map((value) => [value, label(value)] as const)" };
  assert.deepEqual(rawOptionLabels([raw, named]), ["raw.tsx"]);
});

test("app options are labelled in words, never with the API value", () => {
  assert.deepEqual(rawOptionLabels(sources), []);
});
