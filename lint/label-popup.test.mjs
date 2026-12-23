import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const roots = ["frontend/app/src", "frontend/public/src", "frontend/shared/src"];
const labelBody = /<(label|Label)\b[^>]*?(?<!\/)>(.*?)<\/\1>/gs;
const popupOpener = /<(Select|FilterSelect|DropdownMenu|Popover)\b/;

test("a label never wraps a popup, which would reopen it on every choice", () => {
  const findings = roots.flatMap((root) =>
    readdirSync(root, { recursive: true })
      .filter((name) => name.endsWith(".tsx") && !name.includes(".test."))
      .flatMap((name) => {
        const file = join(root, name);
        const source = readFileSync(file, "utf8");
        return [...source.matchAll(labelBody)].flatMap((match) =>
          popupOpener.test(match[2])
            ? [`${file}:${source.slice(0, match.index).split("\n").length}`]
            : [],
        );
      }),
  );
  assert.deepEqual(findings, []);
});
