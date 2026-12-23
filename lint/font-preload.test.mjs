import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../frontend/${path}`, import.meta.url), "utf8");

const sansFaces = [...read("shared/tokens.css").matchAll(/fonts\/(geist-\d+)\.woff2/g)].map(
  (match) => match[1],
);

for (const owner of ["app/font-preload.ts", "public/src/components/font-preload.astro"]) {
  test(`${owner} preloads every sans weight, so text does not reflow when it arrives`, () => {
    assert.ok(sansFaces.length > 0);
    const source = read(owner);
    assert.deepEqual(
      sansFaces.filter((face) => !source.includes(face)),
      [],
    );
  });
}

for (const page of ["public/src/components/layout.astro", "public/src/pages/index.astro"]) {
  test(`${page} renders the font preloads`, () => {
    assert.match(read(page), /<FontPreload \/>/);
  });
}
