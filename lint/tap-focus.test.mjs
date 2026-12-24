import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const frontend = fileURLToPath(new URL("../frontend/", import.meta.url));

const sources = ["app/src", "shared/src", "public/src"].flatMap((root) =>
  readdirSync(join(frontend, root), { recursive: true })
    .filter((path) => path.endsWith(".tsx") && !path.endsWith(".test.tsx"))
    .map((path) => ({
      path: join(root, path),
      code: readFileSync(join(frontend, root, path), "utf8"),
    })),
);

const MOTION_TAG = /<(?:m|motion)\.\w+(?:[^>{]|\{(?:[^{}]|\{[^{}]*\})*\})*>/g;

function hiddenTabStops(files) {
  return files
    .filter((file) =>
      (file.code.match(MOTION_TAG) ?? []).some(
        (tag) => tag.includes("whileTap") && !tag.includes("tabIndex"),
      ),
    )
    .map((file) => file.path);
}

test("a tap animation that adds its own tab stop is reported", () => {
  const stop = { path: "card.tsx", code: "<m.div whileTap={{ scale: 0.98 }}>\n<Button />" };
  const quiet = { path: "chip.tsx", code: "<m.div tabIndex={-1} whileTap={{ scale: 0.98 }}>" };
  assert.deepEqual(hiddenTabStops([stop, quiet]), ["card.tsx"]);
});

test("tap animations leave focus to the control inside", () => {
  assert.deepEqual(hiddenTabStops(sources), []);
});
