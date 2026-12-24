import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const appSource = fileURLToPath(new URL("../frontend/app/src/", import.meta.url));

const sources = readdirSync(appSource, { recursive: true })
  .filter((path) => /\.tsx$/.test(path) && !/\.test\.tsx$|^test[/\\]|devbox/.test(path))
  .map((path) => ({ path, code: readFileSync(join(appSource, path), "utf8") }));

const PAINTED_RED =
  /<(?:Button|DropdownMenuItem)\b(?:(?!\n\s*>|\/>)[\s\S])*?className=[^\n]*\btext-red\b/;
const PLAIN_SIGN_OUT =
  /<(Button|DropdownMenuItem)\b(?![^<]*?(?:variant|tone)="danger")[^<]*?>\s*<LogOut\b/;

function offenders(files) {
  return files
    .filter((file) => PAINTED_RED.test(file.code) || PLAIN_SIGN_OUT.test(file.code))
    .map((file) => file.path);
}

test("a hand painted or unmarked destructive action is reported", () => {
  const painted = { path: "a.tsx", code: '<DropdownMenuItem className="text-red" />' };
  const plain = { path: "b.tsx", code: '<Button variant="outline">\n  <LogOut />' };
  const marked = { path: "c.tsx", code: '<Button variant="danger">\n  <LogOut />' };
  assert.deepEqual(offenders([painted, plain, marked]), ["a.tsx", "b.tsx"]);
});

test("destructive actions and sign out use the shared danger style", () => {
  assert.deepEqual(offenders(sources), []);
});
