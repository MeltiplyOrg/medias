import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const shorthand = /\p{L}\((?:s|es|e|n|en|i|a|o|is|ais)\)|allegato\/i/u;
const catalogs = "frontend/app/src/locales";

test("counts are labelled instead of written with a parenthesised plural", () => {
  const found = readdirSync(catalogs, { recursive: true })
    .filter((name) => name.endsWith(".json"))
    .flatMap((name) => {
      const file = join(catalogs, name);
      return readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) =>
          shorthand.test(line) ? [`${file}:${index + 1}: ${line.trim().slice(0, 120)}`] : [],
        );
    });
  assert.deepEqual(found, []);
});
