import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";

const emptyShadow = /--(?:inset-)?shadow[\w-]*:\s*none\b/g;

test("shadow tokens stay usable in a composed box-shadow, so focus rings survive", () => {
  const offenders = globSync("frontend/{app/src,public/src,shared}/**/*.css", {
    exclude: (entry) => entry.includes("node_modules"),
  }).flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(emptyShadow)].map((match) => `${file}: ${match[0]}`),
  );
  assert.deepEqual(offenders, []);
});
