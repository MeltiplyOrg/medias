import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const components = fileURLToPath(new URL("../frontend/app/src/components/", import.meta.url));

const sources = readdirSync(components, { recursive: true })
  .filter((path) => path.endsWith(".tsx") && !path.endsWith(".test.tsx"))
  .map((path) => ({ path, code: readFileSync(join(components, path), "utf8") }));

const OWNERS = new Set(["layout/island-portal.tsx", "layout/island-confirm.tsx"]);

function barePortals(files) {
  return files
    .filter((file) => !OWNERS.has(file.path) && /\bslots\.\w+/.test(file.code))
    .filter((file) => /\bcreatePortal\(/.test(file.code))
    .map((file) => file.path);
}

test("content portalled straight into the island is reported", () => {
  const bare = { path: "bar.tsx", code: "createPortal(content, island.slots.selection)" };
  const shared = { path: "dock.tsx", code: "<IslandPortal slot={island.slots.page}>" };
  assert.deepEqual(barePortals([bare, shared]), ["bar.tsx"]);
});

test("island content enters and leaves through IslandPortal", () => {
  assert.deepEqual(barePortals(sources), []);
});
