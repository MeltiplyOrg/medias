import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  nextOpenSlot,
  queueSlots,
  showcaseChannels,
  startingQueue,
} from "../frontend/public/src/lib/feature-showcase.ts";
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

test("all homepage photo references resolve to documented local WebP assets", () => {
  const credits = readFileSync(new URL("public/images/landing/CREDITS.md", publicSite), "utf8");
  for (const { file } of Object.values(landingMedia)) {
    const image = readFileSync(new URL(`public/images/landing/${file}`, publicSite));
    assert.equal(image.toString("ascii", 8, 12), "WEBP");
    assert.ok(credits.includes(file), `${file} is missing a source credit`);
  }
});

test("homepage header stays on one row at every width", () => {
  const headerRules = [...stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) =>
    /\.header-(row|nav|actions)\b/.test(selector),
  );
  assert.ok(headerRules.length > 0);
  for (const [, selector, body] of headerRules) {
    assert.doesNotMatch(body, /flex-wrap:\s*wrap|(?<![-\w])width:\s*100%/, selector.trim());
  }
});

test("showcase caption limits match the provider limits the product enforces", () => {
  const providers = readFileSync(
    new URL("../packages/providers/src/limits.ts", import.meta.url),
    "utf8",
  );
  for (const { slug, limit } of showcaseChannels) {
    const block = providers.split(`\n  ${slug}: {`)[1]?.split("\n  },")[0] ?? "";
    const declared = block.match(/maxCaptionCodePoints: ([\d_]+|null)/)?.[1]?.replaceAll("_", "");
    assert.equal(String(limit), declared, slug);
  }
});

test("showcase queue fills the earliest open slot until the week is full", () => {
  const filled = { ...startingQueue };
  const order = [];
  for (let slot = nextOpenSlot(filled); slot !== null; slot = nextOpenSlot(filled)) {
    order.push(`${queueSlots[slot].day} ${queueSlots[slot].time}`);
    filled[slot] = "queued";
  }
  assert.deepEqual(order, ["Mon 17:00", "Wed 17:00", "Fri 09:00", "Fri 17:00"]);
});

test("Tailwind on the public site scans the shared components it renders", () => {
  const theme = readFileSync(new URL("src/styles/public-theme.css", publicSite), "utf8");
  assert.match(theme, /^@source "\.\.\/\.\.\/\.\.\/shared";$/m);
  for (const name of ["primary", "primary-foreground", "ring"])
    assert.ok(theme.includes(`--color-${name}: var(--${name});`), name);
});
