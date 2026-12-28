import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../frontend/", import.meta.url));

const sources = ["app/src", "shared/src", "public/src"].flatMap((folder) =>
  readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(tsx?|astro|css)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => !/\.test\.|[/\\]devbox[/\\]|lint-guardrails-/.test(path))
    .map((path) => ({ path, code: readFileSync(path, "utf8") })),
);

const PER_ITEM_HUE = /\btint:\s*"(?:text|bg)-(?:accent|green|orange|red)\b/;
const DECORATIVE_HUE =
  /(?<![-\w])(?:text|bg|border|fill|stroke)-(?:teal|cyan|violet|purple|pink|yellow)\b|conic-gradient\([^)]*#[\da-f]{6}/i;

function offenders(files) {
  return files
    .filter((file) => PER_ITEM_HUE.test(file.code) || DECORATIVE_HUE.test(file.code))
    .map((file) => file.path);
}

test("a hue per navigation item or a decorative hue is reported", () => {
  const perItem = { path: "a.ts", code: 'tint: "text-green",' };
  const hue = { path: "b.tsx", code: '<Icon className="text-teal" />' };
  const status = { path: "c.tsx", code: 'green: "text-green",' };
  assert.deepEqual(offenders([perItem, hue, status]), ["a.ts", "b.tsx"]);
});

test("colour in the frontend means something", () => {
  assert.deepEqual(offenders(sources), []);
});
