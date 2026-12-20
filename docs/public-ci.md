# CI checks

[The workflow](../.github/workflows/ci.yml) runs on default-branch pushes, pull requests,
and manual dispatch on ephemeral `ubuntu-24.04` runners. Actions use version tags, not
commit hashes.

## Quality gate

- `changes`: select application and image lanes from changed paths.
- `baseline`: vendored agent-skill guard, full-history secret scan, safe-anything
  medium-and-above code/configuration scan, documentation checks, routing regressions;
  always runs.
- `frontend-fast`: app formatting, types, bindings, lint, production dependency audit,
  coverage, production build, public-site checks, and changed-file React diagnostics.
- `cloudflare-fast`: contracts, package/Worker types, tests and builds,
  `check:fast` (Worker bindings, types, strict lint, dead code, formatting, spelling,
  documentation), PostgreSQL integration.
- `cloudflare-tooling`: Node tooling suites, shell lifecycle and release regressions,
  supply-chain/SBOM policy, costs.
- `cloudflare-runtime-checks`: versioned contract release artifact and HTTP health smoke,
  provider OAuth connection state/persistence check, workerd queue capacity check,
  native media processor restart/replay smoke, local topology smoke, and k6 load smoke.
- `managed-release-smoke`: credentials-free staging/production preflight smoke plus
  fresh PostgreSQL role gates, migrations, and installed RLS checks.
- `object-storage-smoke`: live MinIO S3-compatible storage checks plus end-to-end R2/S3
  provider switching through PostgreSQL and the native media processor.
- `emulate-browser`: Chromium OAuth consent and publishing end-to-end tests against the
  local social-media emulators.
- `browser-e2e-core`: development stylesheet and self-hosted Geist font smoke, core
  Chromium Playwright journeys, and production Lighthouse performance check.
- `browser-e2e-publishing`: acceptance Playwright suites for publication lifecycle,
  publishing queues, and composer save/recovery regressions.
- `browser-e2e-workspace`: acceptance Playwright suites for redesigned workspace,
  analytics, public pages, and first-run onboarding/opt-in reporting.
- `browser-e2e-auth-and-cache`: device authorization consent and CLI provenance smoke,
  plus cold/warm/concurrent/lifecycle workerd cache behavior with `pg_stat_statements`.
- `frontend-performance`: production publishing journey budgets and a browser check
  that saves and reloads publishing preferences, including multiple email recipients.
  Traces and JSON reports are retained.
- `slop-gate`: whenever an application lane is selected, runs parallel audits.
  `rules` and `deps` fail on any finding. `new:code` and `new:slop` fail only when a
  rule's count in a file grows past the merge base, so moving old code into a new file
  counts as new.
- `selfhost-images`: when image inputs change, build all three images for amd64 and
  ARM64 on native runners and smoke the exact artifacts. Nothing is published.
- `ci-gate`: requires baseline and every selected lane; rejects failures or cancellations.

Lanes run independently after routing. Docs- and PR-template-only PRs run
baseline and the final gate without installing dependencies. The router
([`github-routing.mjs`](../scripts/ci/github-routing.mjs)) reads
[`github-paths.json`](../scripts/ci/github-paths.json). Default-branch pushes compare
the previous commit; pull requests compare against their merge base. Manual runs and
unavailable ancestry select every lane.

Jobs use the Node.js and Bun versions pinned by
[`install-workspace`](../.github/actions/install-workspace/action.yml) against
disposable Docker PostgreSQL with fixture-only credentials. Tokens have read-only
repository access, checkouts retain no credentials, and no deployment secrets are
supplied. Never execute contributor code through `pull_request_target` or persistent
self-hosted runners.

The safe-anything scan runs offline because locked dependency vulnerabilities already
use osv-scanner. `.safe-anything-baseline.json` is the reviewed existing-finding
baseline; regenerate it with
`safe-anything . --offline --write-baseline .safe-anything-baseline.json` only after
reviewing every new entry.

The Cloudflare lane's `bun run contract:check` compares PRs with their merge base
and, when available, the latest reachable contract release. Breaking spans need a
fresh exact-change review token in one changelog bullet; missing initial-release
baselines are reported explicitly. See the
[contract upgrade procedure](../packages/contracts/README.md).

`bun run test:tooling` includes lint diagnostic regressions and Node tooling tests.
Shell regressions and PostgreSQL suites stay separate; none need deployment
credentials.

Regression fixtures must isolate the rule a test names: clear independent upload limits
when modeling a monthly rollover, use a fresh service cache per cold observation, and
distinguish policy rejection from unrelated auth or server failures. Tests of signed
capability expiry must not let it outlive the persisted write hold.

## Runtime and browser acceptance lanes

All acceptance, storage, caching, device authorization, emulator, load, and managed
release smoke lanes run automatically inside [`ci.yml`](../.github/workflows/ci.yml)
when routed by `changes` (or unconditionally on manual `workflow_dispatch`), and every
selected lane is required by `ci-gate`. All jobs run on GitHub-hosted machines without
deployment secrets.

Browser and runtime lanes use the real API, storage, processor, transport, and consumer
with controlled external Provider responses or local emulators; they do not certify live
credentials, platform audit, or public posting. Playwright retries a failed test twice
under `CI` unless the job overrides `--retries 0`, so treat a retried pass as flaky
rather than clean; traces and screenshots are retained in job artifacts.

`managed-release-smoke` validates credentials-free preflight for staging and production
plus role gates, migrations, and installed RLS on fresh PostgreSQL. It validates the
[managed runbook](alchemy-release.md), not live Cloudflare/Neon resources, email
delivery, or external Provider approval.

The local Alchemy runtime fires no cron triggers locally, so the acceptance API exposes a fixture-only
route that invokes the Automation Worker's scheduled dispatcher through its existing
service binding; stored due times are unchanged and no future clock is injected.

`cloudflare-runtime-checks` runs the versioned contract artifact and production-entry
HTTP health smoke. The
[contract release workflow](../.github/workflows/contract-release.yml) prepares
branch preview artifacts without publishing; protected `contract-v*` tag pushes
on default-branch history alone can publish. See the
[release procedure](../packages/contracts/README.md#prepare-and-publish).

Live deployments follow the
[operator-run release path](alchemy-release.md).

## Self-hosted release images

[`ci.yml`](../.github/workflows/ci.yml) and [`selfhost.yml`](../.github/workflows/selfhost.yml)
share [`selfhost-ci.yml`](../.github/workflows/selfhost-ci.yml), which builds the
app-only workerd runtime, migration image, and native media processor in parallel on
native amd64 and arm64 runners. Two downstream jobs smoke the exact artifacts without
rebuilding: email verification, authenticated database access, signed storage, queue
delivery, media processing, abrupt-restart recovery, and HTTPS.

Ordinary CI has read-only permissions and no registry login. Only published releases
and explicitly requested manual runs publish to GHCR, after image checks and
`cloudflare:check` pass. Lockfile and image vulnerability scans only report in
ordinary CI; high or critical findings block publication. See [self-hosting](self-hosting.md#published-images-and-ci).

## Caching

Cache only what restores faster than it rebuilds. Bun downloads, installed
`node_modules`, browser binaries, and the runtime and database image layers are not
cached. Installation always uses `--frozen-lockfile`.

The processor image keeps a layer cache per architecture. The backend lane persists
Vite's content-addressed task store for type-check and build only — tests, integration
tests, secret scans, and repository checks run every time. No PostgreSQL state or
credentials are cached. Do not enable Vitest's filesystem module cache with the pinned Cloudflare test plugin: the
Worker runtime tries to read host-only cache paths.

## Quality tools

[`install-quality-tool.sh`](../scripts/ci/install-quality-tool.sh) installs pinned,
SHA-256-verified secret, spelling, vulnerability-scan, SBOM, and signing tools.

Spelling checks cover generated third-party notice bundles and localization tests.
File-scoped dictionaries preserve an upstream author's surname and the German month
names asserted by their owning tests. Real-checker controls ensure that other files,
other month names, and ordinary misspellings remain checked. Preserve attribution and
localization semantics rather than replacing them with English spellings.

The secret scanner keeps a live synthetic detection canary and reports redacted
finding details. Proven documentation and test false positives are matched by exact
value, source path, and detector rule, not file or commit exemptions. Real-scanner
controls verify that the processor fixture exception rejects different values,
paths, and prefixed values; different credentials in the same files still fail.

## Runner costs and branch protection

Standard GitHub-hosted runners are
[free for public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions);
larger runners and artifact/cache storage are not. These workflows use standard
runners, and diagnostic artifacts are retained for seven days.

Require `ci-gate` in branch protection. Do not require conditional lane statuses:
deliberately unselected jobs skip. Only a completed hosted run proves the gate passed.
