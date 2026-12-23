import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";

const buttonRule = /(?:^|\})([^{}]*(?:btn|button)[^{}]*)\{([^{}]*)\}/gi;
const accentFill = /(?:^|;)\s*background(?:-color)?:\s*var\(--(?:primary|accent)\)/;
const squared = /(?<![\w-])rounded-(?!full\b)/;

function openingButtonTags(source) {
  return [...source.matchAll(/<Button\b/g)].map(({ index }) => {
    let depth = 0;
    let end = index;
    for (; end < source.length; end++) {
      if (source[end] === "{") depth++;
      else if (source[end] === "}") depth--;
      else if (source[end] === ">" && depth === 0) break;
    }
    return source.slice(index, end);
  });
}

test("ink primary buttons keep the pill shape", () => {
  const offenders = globSync("frontend/{app,public,shared}/src/**/*.tsx", {
    exclude: (entry) => entry.includes("node_modules"),
  }).flatMap((file) =>
    openingButtonTags(readFileSync(file, "utf8")).some(
      (tag) => !/\svariant=(?!"default")/.test(tag) && squared.test(tag),
    )
      ? [file]
      : [],
  );
  assert.deepEqual(offenders, []);
});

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
