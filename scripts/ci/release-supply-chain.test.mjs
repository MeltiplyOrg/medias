import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const release = readFileSync(resolve(root, ".github/workflows/selfhost.yml"), "utf8");
const prepare = readFileSync(resolve(root, ".github/workflows/selfhost-prepare.yml"), "utf8");
const imageCi = readFileSync(resolve(root, ".github/workflows/selfhost-ci.yml"), "utf8");
const alchemyRelease = readFileSync(resolve(root, ".github/workflows/alchemy-release.yml"), "utf8");
const operatorDocs = readFileSync(resolve(root, "docs/self-hosting.md"), "utf8");
const evidenceVerification = readFileSync(
  resolve(root, "scripts/ci/verify-image-evidence.sh"),
  "utf8",
);

test("release publication is gated by lockfile and image vulnerability scans", () => {
  assert.match(imageCi, /fail-on-vulnerabilities:[\s\S]*type: boolean[\s\S]*default: false/u);
  assert.match(imageCi, /--format cyclonedx[\s\S]*--severity HIGH,CRITICAL --exit-code 2/u);
  assert.match(
    imageCi,
    /selfhost-scan-\$\{\{ matrix\.image\.component \}\}-\$\{\{ matrix\.platform\.arch \}\}/u,
  );
  assert.match(
    release,
    /uses: \.\/\.github\/workflows\/selfhost-prepare\.yml[\s\S]*fail-on-vulnerabilities: \$\{\{ github\.event_name == 'release' \|\| inputs\.publish == true \|\| inputs\.mode == 'all' \}\}/u,
  );
  assert.match(
    prepare,
    /uses: \.\/\.github\/workflows\/selfhost-ci\.yml[\s\S]*fail-on-vulnerabilities: \$\{\{ inputs\.fail-on-vulnerabilities \}\}/u,
  );
  assert.match(prepare, /node scripts\/ci\/vulnerability-scan\.mjs --gate/u);
});

test("alchemy release builds self-host artifacts in parallel and tags only after smoke passes", () => {
  assert.match(
    alchemyRelease,
    /selfhost-build:[\s\S]*needs: protection[\s\S]*uses: \.\/\.github\/workflows\/selfhost-prepare\.yml[\s\S]*fail-on-vulnerabilities: true/u,
  );
  assert.match(
    alchemyRelease,
    /selfhost-publish:[\s\S]*needs: \[protection, release, selfhost-build\][\s\S]*uses: \.\/\.github\/workflows\/selfhost\.yml[\s\S]*create-github-release: true[\s\S]*mode: publish-only/u,
  );
  const buildSection = alchemyRelease.match(/  selfhost-build:\n(?:(?: {4}.*)?\n)+/u)?.[0] ?? "";
  assert.doesNotMatch(buildSection, /permissions:/u);
  assert.match(
    release,
    /Verify release tag is available before publication[\s\S]*Publish release tags only after evidence verification[\s\S]*Create GitHub release and tag after verification[\s\S]*Attach SBOMs and provenance to the GitHub release/u,
  );
  assert.doesNotMatch(release, /github\.event_name\s*==\s*'workflow_call'/u);
  assert.match(
    release,
    /concurrency:\n {2}group: selfhost-release-\$\{\{ inputs\.mode && format\('call-\{0\}-\{1\}', github\.run_id, inputs\.tag\) \|\| \(inputs\.publish == true && format\('manual-\{0\}-\{1\}', github\.run_id, inputs\.tag\)\) \|\| format\('\{0\}-\{1\}', github\.event_name, github\.ref\) \}\}\n {2}cancel-in-progress: \$\{\{ github\.event_name == 'workflow_dispatch' && !inputs\.publish && !inputs\.mode \}\}/u,
  );
  for (const [job, dependency] of [
    ["attest-image", "publish"],
    ["preflight-image", "attest-image"],
    ["indexes", "preflight-image"],
    ["attest-index", "indexes"],
    ["preflight-index", "attest-index"],
    ["release-tags", "preflight-index"],
  ]) {
    assert.match(
      release,
      new RegExp(
        `  ${job}:\\n    name: [^\\n]+\\n    needs: ${dependency}\\n    if: \\$\\{\\{ !cancelled\\(\\) && needs\\.${dependency}\\.result == 'success' \\}\\}`,
        "u",
      ),
      job,
    );
  }
});

test("images and indexes are signed, attested, and verified before release tags", () => {
  for (const job of ["attest-image", "attest-index"]) {
    assert.match(release, new RegExp(`${job}:[\\s\\S]*cosign sign --yes`, "u"));
  }
  assert.equal((release.match(/uses: actions\/attest@[0-9a-f]{40}/gu) ?? []).length, 4);
  assert.match(release, /preflight-image:[\s\S]*verify-image-evidence\.sh/u);
  assert.match(release, /preflight-index:[\s\S]*verify-image-evidence\.sh/u);
  assert.match(evidenceVerification, /cosign verify "\$reference"/u);
  assert.match(evidenceVerification, /--predicate-type https:\/\/cyclonedx\.org\/bom/u);
  assert.match(evidenceVerification, /test -s "\$sbom"/u);
  assert.match(release, /indexes:[\s\S]*needs: preflight-image/u);
  assert.match(release, /release-tags:[\s\S]*needs: preflight-index/u);
  assert.match(release, /published_digest" != "\$signed_digest/u);
  assert.match(release, /"\$image@\$amd64_digest" "\$image@\$arm64_digest"/u);
});

test("jobs using repository verification scripts check out the release revision", () => {
  for (const job of ["attest-image", "preflight-image", "attest-index", "preflight-index"]) {
    const start = release.indexOf(`  ${job}:`);
    const remainder = release.slice(start + 1);
    const nextJob = remainder.search(/\n  [a-z0-9-]+:/u);
    const section = nextJob === -1 ? remainder : remainder.slice(0, nextJob);
    assert.match(section, /uses: actions\/checkout@[0-9a-f]{40}/u, job);
  }
});

test("gh release commands name their repository instead of relying on a checkout", () => {
  const jobs = release.split(/\n(?= {2}[a-z0-9-]+:\n)/u);
  for (const job of jobs.filter((section) => section.includes("gh release "))) {
    assert.match(job, /actions\/checkout@|GH_REPO: \$\{\{ github\.repository \}\}/u);
  }
});

test("documented SBOM extraction decodes the Cosign DSSE envelope", () => {
  assert.match(operatorDocs, /jq -s '\.\[-1\]\.payload \| @base64d \| fromjson \| \.predicate'/u);
});

test("release assets carry combined CycloneDX SBOMs and provenance", () => {
  assert.match(release, /combine-cyclonedx\.mjs/u);
  assert.match(
    release,
    /gh release upload "\$RELEASE_TAG" artifacts\/release-sboms\/\*\.cdx\.json artifacts\/release-provenance\/\*\.sigstore\.json --clobber/u,
  );
  assert.match(release, /id: provenance/u);
  assert.match(release, /steps\.provenance\.outputs\.bundle-path/u);
  assert.match(
    release,
    /combined-sbom-\$\{\{ matrix\.component \}\}-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}/u,
  );
});
