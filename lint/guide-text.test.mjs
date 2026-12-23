import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const gestureGuide =
  /click(ing)? (outside|below|anywhere|on empty)|a click outside|on empty space|\bpress(ing)? Esc|Escape(\*\*)? (closes|dismisses)|Escape(\*\*)?, or|\bhover (for|to|over|or|the)\b|\bto close\b.{0,40}\bclick\b/i;

const catalog = "frontend/app/src/locales/en";
const guides = "frontend/public/content/docs";

const findings = (files) =>
  files.flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .flatMap((line, index) =>
        gestureGuide.test(line) ? [`${file}:${index + 1}: ${line.trim().slice(0, 120)}`] : [],
      ),
  );

const listed = (directory, extension) =>
  readdirSync(directory, { recursive: true })
    .filter((name) => name.endsWith(extension))
    .map((name) => join(directory, name));

test("interface and guide text do not explain universal gestures", () => {
  assert.deepEqual(findings([...listed(catalog, ".json"), ...listed(guides, ".mdx")]), []);
});
