import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const roots = ["frontend/app/src", "frontend/shared", "packages", "workers"];
const skipped = /(^|\/)(node_modules|dist|coverage|locales)(\/|$)|\.test\./;

const sources = roots
  .flatMap((root) =>
    readdirSync(root, { recursive: true })
      .filter((name) => /\.tsx?$/.test(name) && !skipped.test(name))
      .map((name) => readFileSync(join(root, name), "utf8")),
  )
  .join("\n");

const referenced = (key) => {
  if (sources.includes(key) || sources.includes(JSON.stringify(key).slice(1, -1))) return true;
  if (sources.includes(key.replaceAll("'", "\\'"))) return true;
  const stem = key
    .split(/\{[^}]+\}/)
    .reduce((long, part) => (part.length > long.length ? part : long));
  return stem !== key && stem.length > 14 && sources.includes(stem);
};

test("every interface string is still used by some source file", () => {
  const catalog = JSON.parse(readFileSync("frontend/app/src/locales/en/ui.json", "utf8"));
  assert.deepEqual(
    Object.keys(catalog).filter((key) => !referenced(key)),
    [],
  );
});
