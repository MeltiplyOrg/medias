import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";

const sources = globSync("frontend/{app/src,public/src,shared/src}/**/*.{ts,tsx,astro}").filter(
  (file) => !file.includes(".test."),
);

test("coarse pointers never get a minimum target under 44px", () => {
  assert.ok(sources.length > 100);
  const small = sources.flatMap((file) =>
    [
      ...readFileSync(file, "utf8").matchAll(
        /pointer-coarse:min-[hw]-(?:[1-9](?:\.5)?|10)(?![\w.])/g,
      ),
    ].map(([match]) => `${file}: ${match}`),
  );
  assert.deepEqual(small, []);
});

test("shared motion hover styles only apply where a pointer can hover", () => {
  const css = readFileSync("frontend/shared/motion.css", "utf8").replaceAll(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const open = [];
  const stuck = [];
  for (const [, prelude, brace] of css.matchAll(/([^{};]*)([{}])/g)) {
    if (brace === "}") open.pop();
    else {
      open.push(prelude.trim());
      if (prelude.includes(":hover") && !open.some((rule) => rule.includes("(hover: hover)")))
        stuck.push(prelude.trim().replaceAll(/\s+/g, " "));
    }
  }
  assert.deepEqual(stuck, []);
});

test("information behind a tooltip also opens on a tap", () => {
  const unreachable = sources.flatMap((file) =>
    Array.from(readFileSync(file, "utf8").matchAll(/<Tooltip(\s[^>]*)?>([\s\S]*?)<\/Tooltip>/g))
      .filter(([, props = "", body]) => body.includes('t("About ') && !props.includes("toggleable"))
      .map(() => file),
  );
  assert.deepEqual(unreachable, [], "A finger cannot hover: pass toggleable to the Tooltip");
});
