import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const interruptible =
  /\[data-(?:menu-surface|side-dialog|navigation-panel|navigation-scrim)\](?:\[[^\]]*\])*\s*[,{]/;

test("popups that can be closed mid-entry use transitions, not keyframes", () => {
  const css = readFileSync("frontend/shared/motion.css", "utf8");
  const restarting = [...css.matchAll(/([^{}]+\{)([^{}]*)\}/g)]
    .filter(([, selector, body]) => interruptible.test(selector) && /^\s*animation:/m.test(body))
    .map(([, selector]) => selector.trim().replaceAll(/\s+/g, " "));
  assert.deepEqual(restarting, []);
});
