import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const specs = new URL("../frontend/app/e2e/", import.meta.url);
const looseOneWordHeading = /getByRole\(\s*"heading",\s*\{\s*name:\s*"\w+",?\s*\}/g;

test("browser specs match a one-word heading name exactly", () => {
  const loose = readdirSync(specs, { recursive: true })
    .filter((file) => /\.(?:ts|mjs)$/.test(file))
    .flatMap((file) =>
      (readFileSync(new URL(file, specs), "utf8").match(looseOneWordHeading) ?? []).map(
        (lookup) => `${file}: ${lookup}`,
      ),
    );
  assert.deepEqual(loose, [], "add exact: true, or the name also matches longer headings");
});
