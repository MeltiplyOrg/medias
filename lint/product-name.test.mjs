import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const selfPath = "lint/product-name.test.mjs";

const companyReferences = [
  /meltiplyorg/gi,
  /medias(\\*\.)meltiply\1com/g,
  // The company's own domain, which hosts the public site at meltiply.com/medias.
  /(?<![\w.@-])meltiply\.com\b/g,
  /Copyright \(C\) \d{4} Meltiply\b/g,
  /\bMeltiply\s+maintainers\b/g,
];

function staleProductNameLines(text) {
  let scrubbed = text;
  for (const pattern of companyReferences) {
    scrubbed = scrubbed.replace(pattern, (match) => match.replace(/[^\n]/g, " "));
  }
  const lines = [];
  scrubbed.split("\n").forEach((line, index) => {
    if (/meltiply/i.test(line)) lines.push(index + 1);
  });
  return lines;
}

describe("staleProductNameLines", () => {
  it("allows company references", () => {
    assert.deepEqual(
      staleProductNameLines(
        [
          "https://github.com/MeltiplyOrg/medias/discussions",
          "ghcr.io/meltiplyorg/medias-runtime",
          "https://medias.meltiply.com",
          "https://meltiply.com/medias",
          "; Domain=meltiply.com",
          String.raw`/ops@medias\.meltiply\.com/`,
          String.raw`'^https://medias\\.meltiply\\.com$'`,
          "Required Notice: Copyright (C) 2026 Meltiply (https://example.com)",
          "a paid commercial license from the Meltiply\nmaintainers.",
        ].join("\n"),
      ),
      [],
    );
  });

  it("rejects the former product name", () => {
    assert.deepEqual(
      staleProductNameLines(
        [
          'import { x } from "@meltiply/domain";',
          "MELTIPLY_API_PORT=8787",
          "# Meltiply",
          String.raw`/ops@meltiply\.com/`,
          "https://app.meltiply.com",
          "GRANT medias_rls TO meltiply_system;",
          "https://github.com/MeltiplyOrg/meltiply",
        ].join("\n"),
      ),
      [1, 2, 3, 4, 5, 6, 7],
    );
  });
});

it("tracked files use the Medias product name", () => {
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: repositoryRoot, encoding: "utf8" })
    .split("\0")
    .filter((file) => file && file !== selfPath);
  const offenders = [];
  for (const file of files) {
    if (/meltiply/i.test(file) && staleProductNameLines(file).length > 0) offenders.push(file);
    let text;
    try {
      text = readFileSync(join(repositoryRoot, file), "utf8");
    } catch (cause) {
      if (cause?.code === "ENOENT") continue;
      throw cause;
    }
    if (text.includes("\0")) continue;
    for (const line of staleProductNameLines(text)) offenders.push(`${file}:${line}`);
  }
  assert.deepEqual(offenders, []);
});
