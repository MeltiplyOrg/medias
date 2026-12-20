import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { landingMedia } from "../frontend/public/src/lib/landing-media.ts";

const publicSite = new URL("../frontend/public/", import.meta.url);
const stylesheet = readFileSync(new URL("src/styles/landing.css", publicSite), "utf8");

test("public homepage uses only the Devin palette", () => {
  const palette = [
    "#f7f6f5",
    "#141414",
    "#efefef",
    "#e7e7e7",
    "#1f1f1f",
    "#7d7d7d",
    "#ffffff",
    "#2200ff",
  ];
  assert.deepEqual(new Set(stylesheet.match(/#[\da-f]{6}\b/gi)), new Set(palette));
});

test("homepage channel logos keep their original luminance differences", () => {
  const logoRule = stylesheet.match(/\.landing-platforms img\s*\{([^}]+)\}/)?.[1] ?? "";
  assert.match(logoRule, /filter:\s*grayscale\(1\);/);
  assert.doesNotMatch(logoRule, /brightness\(0\)|invert\(/);
});

test("homepage thumbnails can shrink inside the bounded workspace previews", () => {
  for (const selector of [
    ".calendar-panel",
    ".calendar-days",
    ".calendar-days > div",
    ".asset-panel",
    ".asset-panel > div",
    ".asset-contact-sheet",
  ]) {
    const rule = stylesheet.split(`\n\n${selector} {`)[1]?.split("}")[0] ?? "";
    assert.match(rule, /grid-template-rows:[^;]*minmax\(0, 1fr\)/, selector);
  }
});

test("all homepage photo references resolve to documented local WebP assets", () => {
  const credits = readFileSync(new URL("public/images/landing/CREDITS.md", publicSite), "utf8");
  for (const { file } of Object.values(landingMedia)) {
    const image = readFileSync(new URL(`public/images/landing/${file}`, publicSite));
    assert.equal(image.toString("ascii", 8, 12), "WEBP");
    assert.ok(credits.includes(file), `${file} is missing a source credit`);
  }
});
