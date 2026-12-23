import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";

const generic = /confirmLabel=\{[^}]*t\("(?:Confirm|OK|Yes)"\)/g;

test("a confirm button names the action it performs", () => {
  const offenders = globSync("frontend/{app,shared}/src/**/*.tsx", {
    exclude: (entry) => entry.includes("node_modules") || entry.includes(".test."),
  }).flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(generic)].map((match) => `${file}: ${match[0]}`),
  );
  assert.deepEqual(offenders, []);
});
