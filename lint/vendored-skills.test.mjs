import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { test } from "node:test";

const cwd = resolve(import.meta.dirname, "..");
const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" });
const license = ".agents/skills/LICENSE-emilkowalski";

test("only the approved Emil Kowalski skill pack can be vendored", () => {
  const files = new Set(
    git("ls-files", "-z", "--", ".agents", ".claude/skills").split("\0").filter(Boolean),
  );
  if (files.size === 0) return;

  const trackedLock = git("ls-files", "--", "skills-lock.json").trim();
  const skills = trackedLock ? JSON.parse(git("show", ":skills-lock.json")).skills : {};
  const approved = new Set(
    Object.entries(skills)
      .filter(
        ([name, skill]) =>
          /^[a-z0-9-]+$/u.test(name) &&
          skill.source === "emilkowalski/skills" &&
          skill.sourceType === "github" &&
          skill.commit === "82d613b20ae1ef6e8c1951232d8f8edabf784f95" &&
          skill.skillPath === `skills/${name}/SKILL.md` &&
          files.has(`.agents/${skill.skillPath}`),
      )
      .map(([name]) => name),
  );
  const unexpected = [...files].filter((file) => {
    if (file === license) return approved.size === 0;
    const match = /^\.agents\/skills\/([a-z0-9-]+)\/[A-Za-z0-9-]+\.md$/u.exec(file);
    return !match || !approved.has(match[1]);
  });
  assert.deepEqual(unexpected, [], "Install generic skills in your agent tool, not here");
  assert.ok(files.has(license), "Include the approved skill pack’s upstream MIT license");
});
