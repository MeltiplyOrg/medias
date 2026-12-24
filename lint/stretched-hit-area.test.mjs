import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const button = readFileSync(
  fileURLToPath(new URL("../frontend/shared/src/components/ui/button.tsx", import.meta.url)),
  "utf8",
);

function pressScales(code) {
  return [...code.matchAll(/(?<![\w:-])(?:motion-reduce:)?active:scale-[\w.[\]]+/g)].map(
    ([name]) => name,
  );
}

function trapsStretchedArea(className) {
  return /active:scale-100$/.test(className);
}

test("a press scale of 100% is reported", () => {
  const classes = "active:scale-97 motion-reduce:active:scale-100 active:scale-none";
  assert.deepEqual(pressScales(classes).filter(trapsStretchedArea), [
    "motion-reduce:active:scale-100",
  ]);
});

test("a button that should not move on press clears the scale", () => {
  assert.deepEqual(pressScales(button).filter(trapsStretchedArea), []);
  assert.match(button, /bare: "[^"]*\bactive:scale-none\b/);
});
