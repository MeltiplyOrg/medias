import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { platformIconSpecs } from "../frontend/shared/platform-icons.ts";

const root = new URL("../", import.meta.url);

test("every domain platform has a shared icon, so it appears on the landing page", () => {
  const domain = readFileSync(new URL("packages/domain/src/index.ts", root), "utf8");
  const list = domain.match(/PLATFORM_IDS: readonly Platform\[\] = \[([^\]]+)\]/)?.[1] ?? "";
  const ids = [...list.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.notEqual(ids.length, 0);
  assert.deepEqual(platformIconSpecs.map((spec) => spec.slug).sort(), ids.sort());
});

test("every shared platform icon file ships with both the app and the public site", () => {
  for (const spec of platformIconSpecs) {
    for (const source of [spec.lightSrc, spec.darkSrc].filter(Boolean)) {
      for (const site of ["frontend/app/public", "frontend/public/public"]) {
        assert.ok(existsSync(new URL(`${site}${source}`, root)), `${site}${source} is missing`);
      }
    }
  }
});
