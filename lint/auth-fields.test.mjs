import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const appSource = fileURLToPath(new URL("../frontend/app/src/", import.meta.url));

const sources = readdirSync(appSource, { recursive: true })
  .filter((path) => /\.tsx$/.test(path) && !/\.test\.tsx$|^test[/\\]|devbox/.test(path))
  .map((path) => ({ path, code: readFileSync(join(appSource, path), "utf8") }));

function plainPasswordInputs(files) {
  return files
    .filter((file) =>
      [...file.code.matchAll(/<Input\b(?:=>|[^>])*\/>/g)].some(
        ([tag]) => /type="password"/.test(tag) && !/\breadOnly\b/.test(tag),
      ),
    )
    .map((file) => file.path);
}

test("a typed password without a reveal button is reported", () => {
  const plain = { path: "plain.tsx", code: '<Input type="password" onChange={(e) => set(e)} />' };
  const shown = { path: "key.tsx", code: '<Input type="password" readOnly value={key} />' };
  const shared = { path: "form.tsx", code: "<PasswordField value={password} />" };
  assert.deepEqual(plainPasswordInputs([plain, shown, shared]), ["plain.tsx"]);
});

test("every typed password uses PasswordField", () => {
  assert.deepEqual(plainPasswordInputs(sources), []);
});

function copiedFields(files) {
  return files
    .filter((file) => /-sample\.tsx$/.test(file.path) && /<Input\b/.test(file.code))
    .map((file) => file.path);
}

test("a loading stand-in that hand-copies a field is reported", () => {
  const copied = { path: "a-sample.tsx", code: "<Input readOnly />" };
  const shared = { path: "b-sample.tsx", code: '<AuthField id="x" label={label} readOnly />' };
  const screen = { path: "screen.tsx", code: "<Input value={value} />" };
  assert.deepEqual(copiedFields([copied, shared, screen]), ["a-sample.tsx"]);
});

test("loading stand-ins render the shared field components", () => {
  assert.deepEqual(copiedFields(sources), []);
});
