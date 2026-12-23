import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const appSource = fileURLToPath(new URL("../frontend/app/src/", import.meta.url));

const sources = readdirSync(appSource, { recursive: true })
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$|^test[/\\]|devbox/.test(path))
  .map((path) => ({ path, code: readFileSync(join(appSource, path), "utf8") }));

function handBuiltPanels(files) {
  return files.filter((file) => /\brounded-window\b/.test(file.code)).map((file) => file.path);
}

test("a feature that draws its own panel is reported", () => {
  const own = { path: "consent.tsx", code: '<section className="rounded-window border" />' };
  const shared = { path: "sign-in.tsx", code: "<StandalonePanel />" };
  assert.deepEqual(handBuiltPanels([own, shared]), ["consent.tsx"]);
});

test("app screens take their panel from StandalonePanel or a shared dialog", () => {
  assert.deepEqual(handBuiltPanels(sources), []);
});
