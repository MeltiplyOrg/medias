import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const frontend = fileURLToPath(new URL("../frontend/", import.meta.url));
const roots = ["app/src", "public/src", "shared/src"];

const sources = roots.flatMap((root) =>
  readdirSync(join(frontend, root), { recursive: true }).flatMap((file) =>
    /\.(tsx?|astro)$/.test(file) && !/\.test\./.test(file) ? [join(root, file)] : [],
  ),
);

const isAccidental = (classes) =>
  /(^|\s|:)animate-(in|out)(\s|$)/.test(classes) &&
  /(^|\s|:)duration-[\d([]/.test(classes) &&
  !/(^|\s|:)transition/.test(classes);

test("an entrance animation times itself with animation-duration, never a bare duration", () => {
  const offenders = sources.flatMap((file) =>
    Array.from(readFileSync(join(frontend, file), "utf8").matchAll(/"([^"\n]*)"/g)).flatMap(
      (match) => (isAccidental(match[1]) ? [`${file}: ${match[1]}`] : []),
    ),
  );
  assert.deepEqual(offenders, []);
});
