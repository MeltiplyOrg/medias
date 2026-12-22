import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const appSource = fileURLToPath(new URL("../frontend/app/src/", import.meta.url));

const sources = readdirSync(appSource, { recursive: true })
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$|^test[/\\]/.test(path))
  .map((path) => ({
    path: relative(appSource, join(appSource, path)),
    code: readFileSync(join(appSource, path), "utf8"),
  }));

const declaration =
  /^export (?:async )?(?:function|const) ([A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*)\b(?: = (?:React\.)?(?:memo|forwardRef)\(\s*(?:async )?function \1\b)?/gm;

function unreferenced(files) {
  const orphans = [];
  for (const file of files) {
    for (const [statement, name] of file.code.matchAll(declaration)) {
      const word = new RegExp(`\\b${name}\\b`);
      const displayName = new RegExp(`^${name}\\.displayName = .*$`, "gm");
      const own = file.code.replace(statement, "").replace(displayName, "");
      const used = files.some((other) => word.test(other === file ? own : other.code));
      if (!used) orphans.push(`${file.path}: ${name}`);
    }
  }
  return orphans;
}

test("a component only its tests render is reported", () => {
  const card = { path: "card.tsx", code: "export function Card() {}\n" };
  const memo = {
    path: "memo.tsx",
    code: 'export const Row = React.memo(function Row() {});\nRow.displayName = "Row";\n',
  };
  assert.deepEqual(unreferenced([card, memo]), ["card.tsx: Card", "memo.tsx: Row"]);
  const page = { path: "page.tsx", code: "const page = <><Card /><Row /></>;\n" };
  assert.deepEqual(unreferenced([card, memo, page]), []);
});

test("every exported app component is referenced by production code", () => {
  assert.deepEqual(unreferenced(sources), []);
});
