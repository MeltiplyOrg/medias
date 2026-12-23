import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";

const buttonRule = /(?:^|\})([^{}]*(?:btn|button)[^{}]*)\{([^{}]*)\}/gi;
const accentFill = /(?:^|;)\s*background(?:-color)?:\s*var\(--(?:primary|accent)\)/;

test("stylesheet buttons are ink pills, because the accent only marks", () => {
  const offenders = globSync("frontend/{app/src,public/src,shared}/**/*.css", {
    exclude: (entry) => entry.includes("node_modules"),
  }).flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(buttonRule)].flatMap(([, selector, body]) =>
      accentFill.test(body) ? [`${file}: ${selector.trim().replaceAll(/\s+/g, " ")}`] : [],
    ),
  );
  assert.deepEqual(offenders, []);
});
