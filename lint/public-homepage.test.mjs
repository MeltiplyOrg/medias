import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import {
  nextOpenSlot,
  queueSlots,
  showcaseChannels,
  startingQueue,
} from "../frontend/public/src/lib/feature-showcase.ts";
import { tour, walkthrough } from "../frontend/public/src/lib/landing-media.ts";

const publicSite = new URL("../frontend/public/", import.meta.url);
const stylesheet = readFileSync(new URL("src/styles/landing.css", publicSite), "utf8");

const palette = {
  devin: ["#f7f6f5", "#141414", "#efefef", "#e7e7e7", "#1f1f1f", "#7d7d7d", "#ffffff", "#4b5bd6"],
  headlinePills: ["#dcf2e3", "#16a34a", "#dbe7fd", "#2563eb", "#eab308"],
  platformTiles: ["#0866ff"],
  assistantAvatars: ["#fbeae3", "#d97757", "#f3f4f6", "#17181c"],
};

test("public homepage adds no colour outside its named palette groups", () => {
  const used = new Set(stylesheet.toLowerCase().match(/#[\da-f]{6}\b/g));
  assert.deepEqual(used, new Set(Object.values(palette).flat()));
});

test("homepage channel logos keep their brand colours", () => {
  const logoRules = [...stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) =>
    /\.hero-platform\b[^,{]*\bimg\b|\.hero-platform--[a-z]+ img\b/.test(selector),
  );
  assert.ok(logoRules.length > 0);
  for (const [, selector, body] of logoRules)
    assert.doesNotMatch(body, /(?<![-\w])filter\s*:/, selector.trim());
});

test("every homepage clip ships both formats and a poster, small enough to stream", () => {
  for (const { name } of [walkthrough, ...tour]) {
    const file = (extension) => new URL(`public/videos/landing/${name}.${extension}`, publicSite);
    assert.equal(readFileSync(file("mp4")).toString("ascii", 4, 8), "ftyp", `${name}.mp4`);
    assert.equal(readFileSync(file("webm")).readUInt32BE(0), 0x1a45dfa3, `${name}.webm`);
    assert.equal(readFileSync(file("webp")).toString("ascii", 8, 12), "WEBP", `${name}.webp`);
    for (const extension of ["mp4", "webm"])
      assert.ok(statSync(file(extension)).size < 6 * 1024 * 1024, `${name}.${extension}`);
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
  const filled = new Map(startingQueue);
  const order = [];
  for (let slot = nextOpenSlot(filled); slot !== null; slot = nextOpenSlot(filled)) {
    order.push(`${queueSlots[slot].day} ${queueSlots[slot].time}`);
    filled.set(slot, "queued");
  }
  assert.deepEqual(order, ["Mon 17:00", "Wed 17:00", "Fri 09:00", "Fri 17:00"]);
});

test("Tailwind on the public site scans the shared components it renders", () => {
  const theme = readFileSync(new URL("src/styles/public-theme.css", publicSite), "utf8");
  assert.match(theme, /^@source "\.\.\/\.\.\/\.\.\/shared";$/m);
  for (const name of ["primary", "primary-foreground", "ring"])
    assert.ok(theme.includes(`--color-${name}: var(--${name});`), name);
});

test("homepage hover styles only apply where a pointer can hover", () => {
  const open = [];
  const stuck = [];
  for (const [, prelude, brace] of stylesheet.matchAll(/([^{};]*)([{}])/g)) {
    if (brace === "}") open.pop();
    else {
      open.push(prelude.trim());
      if (prelude.includes(":hover") && !open.some((rule) => rule.includes("(hover: hover)")))
        stuck.push(prelude.trim());
    }
  }
  assert.deepEqual(stuck, []);
});
