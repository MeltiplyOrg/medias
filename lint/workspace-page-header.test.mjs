import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../frontend/app/src/", import.meta.url));
const workspaceRoots = [
  "app/(dashboard)",
  "components/analytics",
  "components/billing",
  "components/channels",
  "components/posts",
  "components/settings",
  "components/layout/workspace-settings.tsx",
  "components/layout/workspace-shell-sample.tsx",
  "components/layout/workspace-surface.tsx",
];
const outsideWorkspaceShell = new Set(["components/channels/channel-assignment.tsx"]);

function componentFiles(path) {
  if (path.endsWith(".tsx")) return path.endsWith(".test.tsx") ? [] : [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() || entry.name.endsWith(".tsx")
      ? componentFiles(join(path, entry.name))
      : [],
  );
}

test("workspace pages leave the page title to the top bar", () => {
  const visible = workspaceRoots
    .flatMap((root) => {
      try {
        return componentFiles(join(source, root));
      } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
      }
    })
    .filter((file) => !outsideWorkspaceShell.has(relative(source, file)))
    .flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/<h1\b[^>]*>/g)]
        .filter(([tag]) => !/className="sr-only"/.test(tag))
        .map(() => relative(source, file)),
    );
  assert.deepEqual(visible, []);
});
