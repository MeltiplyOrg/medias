import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const excludedDirs = new Set(["node_modules", "dist", "generated", ".astro", ".wrangler"]);

function collectSourceFiles(root, files = []) {
  for (const entry of readdirSync(root)) {
    if (excludedDirs.has(entry)) continue;
    const path = join(root, entry);
    if (statSync(path).isDirectory()) {
      collectSourceFiles(path, files);
    } else if (
      /\.[cm]?tsx?$/.test(entry) &&
      !entry.includes(".test.") &&
      !entry.includes(".spec.")
    ) {
      files.push(path);
    }
  }
  return files;
}

function collectTypeScriptFiles(root, files = []) {
  for (const entry of readdirSync(root)) {
    if (excludedDirs.has(entry)) continue;
    const path = join(root, entry);
    if (statSync(path).isDirectory()) collectTypeScriptFiles(path, files);
    else if (/\.[cm]?tsx?$/.test(entry)) files.push(path);
  }
  return files;
}

function collectIdentifiers(pattern) {
  const occurrences = new Map();
  for (const workspace of ["packages", "workers", "frontend"]) {
    for (const file of collectSourceFiles(join(repositoryRoot, workspace))) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(pattern)) {
        const id = match[1];
        const sites = occurrences.get(id) ?? [];
        sites.push(relative(repositoryRoot, file));
        occurrences.set(id, sites);
      }
    }
  }
  return [...occurrences.entries()].filter(([, sites]) => sites.length > 1);
}

test("Data.TaggedError tags are unique across packages, workers, and frontend", () => {
  const duplicates = collectIdentifiers(/Data\.TaggedError\(\s*["']([^"']+)["']\s*\)/g);
  assert.deepEqual(
    duplicates,
    [],
    `Duplicate Data.TaggedError tags found: ${JSON.stringify(duplicates)}`,
  );
});

test("Context.Service identifiers are unique across packages, workers, and frontend", () => {
  const duplicates = collectIdentifiers(
    /Context\.Service<[\s\S]*?>\(\)\(\s*["']([^"']+)["']\s*\)/g,
  );
  assert.deepEqual(
    duplicates,
    [],
    `Duplicate Context.Service identifiers found: ${JSON.stringify(duplicates)}`,
  );
});

test("frontend MSW usage stays on the version 3 API", () => {
  const root = join(repositoryRoot, "frontend/app/src");
  const offenders = [];
  for (const file of collectTypeScriptFiles(root)) {
    const source = readFileSync(file, "utf8");
    if (
      /(?:from\s+|import\s*\(\s*)["']msw["']/.test(source) ||
      source.includes("onUnhandledRequest")
    )
      offenders.push(relative(repositoryRoot, file));
  }
  assert.deepEqual(
    offenders,
    [],
    `Use msw/http protocol entrypoints and onUnhandledFrame with MSW 3: ${offenders.join(", ")}`,
  );
});

test("media failure copy stays typed, actionable, and free of processing internals", () => {
  const tile = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/composer/attachment-tile.tsx"),
    "utf8",
  );
  const state = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/composer/attachment-state.ts"),
    "utf8",
  );
  const upload = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/composer/attachment-upload.ts"),
    "utf8",
  );
  const processing = readFileSync(
    join(repositoryRoot, "workers/automation/src/asset-processing.ts"),
    "utf8",
  );
  assert.doesNotMatch(
    tile,
    /failureMessage/,
    "attachment tiles must render attachmentPhase copy, not raw asset failure_message internals",
  );
  assert.ok(
    state.includes("unsupportedProcessingCodes") &&
      state.includes('failureCode === "corrupt_media"'),
    "attachment phases must classify typed processing failure causes",
  );
  assert.ok(
    upload.includes("decodeUploadFailure(error)") && upload.includes("uploadFailureMessage("),
    "upload failures must decode and use the typed public upload failure mapper",
  );
  assert.ok(
    processing.includes("publicAssetProcessingFailure(assetType, failure)"),
    "media failure persistence must sanitize messages through publicAssetProcessingFailure",
  );
  for (const [name, source] of [
    ["attachment state", state],
    ["asset processing", processing],
  ]) {
    assert.doesNotMatch(
      source,
      /declared_media_type_unsupported/,
      `${name} must not retain the removed processor-era media type failure code`,
    );
  }
});

test("media inspection has no Cloudflare Container or media-processor runtime", () => {
  const automationWorker = readFileSync(
    join(repositoryRoot, "infra/alchemy/automation-worker.ts"),
    "utf8",
  );
  const automationSource = collectTypeScriptFiles(join(repositoryRoot, "workers/automation/src"))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
  const selfhostRuntime = readFileSync(
    join(repositoryRoot, "scripts/selfhost/runtime.mjs"),
    "utf8",
  );
  const compose = readFileSync(join(repositoryRoot, "compose.selfhost.yml"), "utf8");
  for (const [name, source] of [
    ["automation worker infrastructure", automationWorker],
    ["automation source", automationSource],
    ["self-host runtime", selfhostRuntime],
    ["self-host compose", compose],
  ]) {
    assert.doesNotMatch(
      source,
      /MEDIA_PROCESSOR|MediaProcessorContainer|native-processor|Cloudflare\.Container|workers\/automation\/processor/,
      `${name} must not reintroduce the Cloudflare media container`,
    );
  }
  assert.equal(
    existsSync(join(repositoryRoot, "workers/automation/processor")),
    false,
    "the processor Dockerfile and engine directory must stay removed",
  );
  assert.ok(
    automationSource.includes('from "./media-inspector"') &&
      automationSource.includes("inspectMedia("),
    "asset processing must use structural TypeScript media inspection",
  );
  const assetPolicy = readFileSync(
    join(repositoryRoot, "packages/domain/src/asset-policy.ts"),
    "utf8",
  );
  assert.doesNotMatch(
    assetPolicy,
    /image\/gif|video\/quicktime/,
    "upload intake must not reaccept formats that require server transformation",
  );
  const attachmentSection = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/composer/attachment-section.tsx"),
    "utf8",
  );
  assert.ok(
    attachmentSection.includes('accept="image/jpeg,image/png,image/webp,video/mp4"'),
    "the composer must advertise exactly the publish-ready upload types",
  );
});

test("docs client navigation preserves cross-page hash targets", () => {
  const scroll = readFileSync(
    join(repositoryRoot, "frontend/public/src/scripts/public-scroll.ts"),
    "utf8",
  );
  assert.ok(
    scroll.includes("event.to.hash") && scroll.includes("document.getElementById"),
    "public scroll must retain and resolve the destination hash after client navigation",
  );
  assert.match(
    scroll,
    /addEventListener\("astro:page-load"/,
    "public scroll must restore the hash target after the swapped page loads",
  );
});

test("cookie notice rendering consumes injected copy for every user-facing string", () => {
  const source = readFileSync(
    join(repositoryRoot, "frontend/shared/src/components/ui/cookie-notice.tsx"),
    "utf8",
  );
  for (const field of [
    "allowFunctional",
    "optionalStorageCopy",
    "preferencesSaved",
    "readCookiePolicy",
    "rejectOptional",
    "yourCookieChoices",
  ]) {
    assert.ok(
      source.includes(`copy.${field}`),
      `cookie-notice.tsx must render copy.${field} from the injected copy object`,
    );
  }
  assert.doesNotMatch(
    source,
    /Your cookie choices|Allow functional|Reject optional|Preferences saved|Read our cookie policy/,
    "cookie-notice.tsx must not reintroduce hardcoded English copy",
  );
});

test("edge panels slide in solid instead of fading over the page", () => {
  const css = readFileSync(join(repositoryRoot, "frontend/shared/motion.css"), "utf8");
  const panels = [
    ...css.matchAll(/(\[data-(?:side-dialog|navigation-panel)\](?:\[[\w-]+\])?[^{}]*)\{([^}]*)\}/g),
  ].filter(([, selector]) => !selector.includes("nth-child") && !selector.includes("body"));
  assert.ok(panels.length >= 4);
  for (const [, selector, body] of panels) assert.doesNotMatch(body, /opacity/, selector.trim());
});

test("an outgoing tab panel leaves at once instead of stacking under the next one", () => {
  const source = readFileSync(
    join(repositoryRoot, "frontend/shared/src/components/ui/tabs.tsx"),
    "utf8",
  );
  const [, content] = source.split("export const TabsContent");
  assert.match(content, /data-ending-style:hidden/);
});

test("the workspace skeleton is only ever loaded on demand", () => {
  const app = join(repositoryRoot, "frontend/app/src");
  const offenders = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
    .filter((file) =>
      /^import [^;]*from "[^"]*workspace-loading-skeleton";/m.test(
        readFileSync(join(app, file), "utf8"),
      ),
    );
  assert.deepEqual(offenders, []);
});

test("the shared avatar ships only the drawing style the product uses", () => {
  const source = readFileSync(
    join(repositoryRoot, "frontend/shared/src/components/ui/avatar.tsx"),
    "utf8",
  );
  const packages = [...source.matchAll(/from "(@dicebear\/[a-z-]+)"/g)].map((match) => match[1]);
  assert.deepEqual(packages, ["@dicebear/core", "@dicebear/lorelei"]);
});

test("frontend globals.css declares @layer ui-sdk before Tailwind import", () => {
  const css = readFileSync(join(repositoryRoot, "frontend/app/src/app/globals.css"), "utf8");
  const uiSdkLayerIndex = css.indexOf("@layer ui-sdk;");
  const tailwindImportIndex = css.indexOf('@import "tailwindcss";');
  assert.ok(uiSdkLayerIndex >= 0, "globals.css must declare `@layer ui-sdk;`");
  assert.ok(tailwindImportIndex >= 0, 'globals.css must import `"tailwindcss"`');
  assert.ok(
    uiSdkLayerIndex < tailwindImportIndex,
    '`@layer ui-sdk;` must precede `@import "tailwindcss";` so shared utilities win over UI SDK defaults',
  );
});

test("UI preview worker remains isolated with no backend bindings or secrets", async () => {
  const { previewWorkerOptions } = await import("../frontend/app/e2e/preview-server.mjs");
  const options = previewWorkerOptions({
    assetsDirectory: "frontend/app/dist/ui-preview",
    bundlePath: "frontend/app/dist/ui-preview-worker/worker.js",
  });
  for (const key of [
    "services",
    "serviceBindings",
    "hyperdrives",
    "r2Buckets",
    "d1Databases",
    "kvNamespaces",
    "queues",
    "durableObjects",
    "workflows",
    "sendEmail",
    "bindings",
  ]) {
    assert.equal(options[key], undefined, `UI preview must not declare ${key}`);
  }
  assert.equal(options.assets.binding, "ASSETS");
  assert.equal(options.name, "medias-ui-preview");
});

test("native tracing is the only span pipeline across asynchronous boundaries", () => {
  const observabilityIndex = readFileSync(
    join(repositoryRoot, "packages/observability/src/index.ts"),
    "utf8",
  );
  const effectTracer = readFileSync(
    join(repositoryRoot, "packages/observability/src/effect-tracer.ts"),
    "utf8",
  );
  const relay = readFileSync(join(repositoryRoot, "workers/automation/src/outbox.ts"), "utf8");
  const api = readFileSync(join(repositoryRoot, "workers/api/src/index.ts"), "utf8");
  const automation = readFileSync(join(repositoryRoot, "workers/automation/src/index.ts"), "utf8");
  const providerHttp = readFileSync(join(repositoryRoot, "packages/providers/src/http.ts"), "utf8");
  const replyWorkflow = readFileSync(
    join(repositoryRoot, "workers/automation/src/messages.ts"),
    "utf8",
  );
  for (const [name, source] of [
    ["observability index", observabilityIndex],
    ["Effect tracer", effectTracer],
    ["outbox relay", relay],
    ["API entrypoint", api],
    ["automation entrypoint", automation],
    ["provider HTTP", providerHttp],
  ]) {
    assert.doesNotMatch(
      source,
      /exportOtlpSpan|OTLP_TRACES_ENDPOINT|otlp-payload/,
      `${name} must not reintroduce the hand-written OTLP exporter`,
    );
  }
  for (const [name, source, pattern] of [
    ["API entrypoint", api, /registerNativeTracing\(tracing\)/],
    ["automation entrypoint", automation, /registerNativeTracing\(tracing\)/],
    ["Effect tracer", effectTracer, /tracing\.startSpan\(options\.name\)/],
    ["Effect tracer", effectTracer, /tracing\.withActiveSpan/],
    ["outbox relay", relay, /withNativeSpan\(\s*"outbox\.relay"/],
    ["outbox relay upstream link", relay, /addNativeFollowsFromLink\(span, inherited\)/],
    ["provider HTTP", providerHttp, /headers\.set\("traceparent"/],
    ["reply workflow carrier", replyWorkflow, /traceparent: message\.traceparent/],
  ]) {
    assert.match(
      source,
      pattern,
      `${name} must use native spans or propagate the W3C trace carrier`,
    );
  }
});

test("analytics calendar extraction is pinned to UTC inside PostgreSQL", () => {
  const source = readFileSync(join(repositoryRoot, "workers/api/src/analytics-service.ts"), "utf8");
  for (const pattern of [
    /\(snapshot_at AT TIME ZONE 'UTC'\)::date/,
    /\(published_at AT TIME ZONE 'UTC'\)::date/,
    /EXTRACT\(DOW FROM c\.published_at AT TIME ZONE 'UTC'\)/,
    /EXTRACT\(HOUR FROM c\.published_at AT TIME ZONE 'UTC'\)/,
    /date_trunc\('day', snapshot\.captured_at AT TIME ZONE 'UTC'\)/,
  ]) {
    assert.match(
      source,
      pattern,
      `${pattern} must remain UTC-pinned so analytics calendar boundaries do not follow the database session timezone`,
    );
  }
});

test("private analytics and reporting GETs stay uncacheable and analytics windows stay warm in the SPA", () => {
  for (const [path, operationIds] of [
    [
      "workers/api/src/contract/analytics.ts",
      [
        "getAnalyticsSummary",
        "getAnalyticsPosts",
        "getAnalyticsDashboard",
        "getDistributionAnalytics",
      ],
    ],
    ["workers/api/src/contract/platforms.ts", ["listPlatformCapabilities"]],
    ["workers/api/src/contract/reporting.ts", ["getReportingPolicy", "getReportingFeedback"]],
  ]) {
    const source = readFileSync(join(repositoryRoot, path), "utf8");
    for (const operationId of operationIds) {
      const operation = source.match(
        new RegExp(`export const ${operationId} = defineQuery\\(\\{([\\s\\S]*?)\\n\\}\\);`),
      );
      assert.ok(operation, `${operationId} must remain a registered query operation`);
      assert.match(
        operation[1],
        /noStore: "private"/,
        `${operationId} must keep private, no-store cache handling`,
      );
    }
  }
  const privateData = readFileSync(
    join(repositoryRoot, "workers/api/src/contract/private-data.ts"),
    "utf8",
  );
  const exportOperation = privateData.match(
    /export const exportWorkspaceData = defineQuery\(\{([\s\S]*?)\n\}\);/,
  );
  assert.ok(exportOperation, "exportWorkspaceData must remain a registered query operation");
  assert.match(
    exportOperation[1],
    /noStore: true/,
    "workspace export must keep its existing no-store cache behavior",
  );
  assert.doesNotMatch(
    exportOperation[1],
    /noStore: "private"/,
    "workspace export cache behavior must not be changed while scoping analytics/reporting responses",
  );
  const queries = readFileSync(join(repositoryRoot, "frontend/app/src/lib/queries.ts"), "utf8");
  const windowHook = queries.match(/function useAnalyticsWindow[\s\S]*?\n\}/);
  assert.ok(windowHook, "analytics range windows must remain centralized");
  assert.match(
    windowHook[0],
    /staleTime: referenceFreshnessMs/,
    "analytics range windows must use the shared freshness interval",
  );
  assert.match(
    windowHook[0],
    /gcTime: privateCacheRetentionMs/,
    "analytics range windows must use the shared private retention interval",
  );
  assert.doesNotMatch(
    windowHook[0],
    /gcTime: 0/,
    "analytics range windows must survive warm SPA navigation",
  );
  assert.match(
    queries,
    /refetchQueries\(\{ queryKey: \["analytics", "window"\], type: "active" \}\)/,
    "explicit analytics refreshes must regenerate the active window",
  );
});

test("analytics filtering preserves history and reports URL normalization visibly", () => {
  const source = [
    readFileSync(
      join(repositoryRoot, "frontend/app/src/components/analytics/analytics-view.tsx"),
      "utf8",
    ),
    readFileSync(
      join(repositoryRoot, "frontend/app/src/components/analytics/analytics-helpers.ts"),
      "utf8",
    ),
    readFileSync(
      join(repositoryRoot, "frontend/app/src/components/analytics/analytics-measured-as-of.tsx"),
      "utf8",
    ),
  ].join("\n");
  assert.match(
    source,
    /inspectAnalyticsSearchParams\(searchParams, analyticsPlatforms\b/,
    "analytics must inspect invalid and repeated share-link filters",
  );
  assert.match(
    source,
    /invalid or repeated\. They were normalized/,
    "analytics URL normalization must remain visible rather than silent",
  );
  assert.match(
    source,
    /Stored metrics remain visible, but they are no longer syncing/,
    "disconnecting an analytics Channel must not erase historical metrics from the page",
  );
  assert.match(
    source,
    /Historical metrics remain visible here if a Channel is disconnected later/,
    "a never-connected workspace must keep distinct first-use analytics copy",
  );
  assert.match(
    source,
    /Try a longer range, or reconnect an analytics-capable Channel/,
    "a disconnected workspace with out-of-range posts must not be told it has no analytics data",
  );
  assert.match(
    source,
    /useAnalyticsHistoricalPresence/,
    "analytics must distinguish disconnected history from a never-connected workspace",
  );
  assert.match(
    source,
    /referencesResolved = !referencesPending && referenceError === null/,
    "missing-channel analytics guidance must wait for resolved capability and account references",
  );
  assert.match(
    source,
    /lastSyncLabel !== null/,
    "the analytics sync header must not render a missing-channel claim while references are unresolved",
  );
  assert.match(
    source,
    /noAnalyticsProviders = referencesResolved && analyticsPlatforms\?\.length === 0/,
    "analytics must distinguish missing providers from disconnected Channels",
  );
  assert.match(
    source,
    /!noAnalyticsProviders && capableConnectedPlatforms\.length === 0/,
    "the disconnected Channel claim must not render when no analytics-capable provider exists",
  );
});

test("reporting disclosure and installation identifiers stay scoped to reality", () => {
  const disclosure = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/settings/reporting-disclosure.tsx"),
    "utf8",
  );
  const settings = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/settings/reporting-settings.tsx"),
    "utf8",
  );
  const onboarding = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/onboarding/onboarding-wizard.tsx"),
    "utf8",
  );
  const feedbackCopy = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/onboarding/discovery-feedback.tsx"),
    "utf8",
  );
  const routes = readFileSync(join(repositoryRoot, "workers/api/src/reporting-routes.ts"), "utf8");
  const service = readFileSync(join(repositoryRoot, "packages/reporting/src/service.ts"), "utf8");
  assert.match(
    disclosure,
    /policy\?\.destination_configured &&/,
    "the PostHog destination sentence must not render when no destination is configured",
  );
  assert.match(
    disclosure,
    /description=\{descriptions\[category\]\}/,
    "each category toggle must render exactly the disclosed payload description",
  );
  for (const [surface, source] of [
    ["settings", settings],
    ["onboarding", onboarding],
  ]) {
    assert.match(
      source,
      /<ReportingCategoryRows\b/,
      `${surface} must render the shared, disclosed category toggles`,
    );
  }
  assert.match(
    onboarding,
    /destinationConfigured=\{stored\?\.destination_configured === true\}/,
    "onboarding must pass the stored destination state to the feedback copy",
  );
  assert.match(
    feedbackCopy,
    /destinationConfigured\s*\?\s*t\(\s*"Optional\.[^"]*Share feedback sends only your selected answer to PostHog Cloud/,
    "onboarding feedback copy must name PostHog only when a destination is configured",
  );
  assert.match(
    feedbackCopy,
    /because no reporting destination is configured, Share feedback saves only your selected answer on this installation/,
    "onboarding feedback copy must not claim delivery when no destination is configured",
  );
  assert.match(
    routes,
    /ownerCanChange \? policy\.installationReportingId : null/,
    "installation reporting identifiers must not be exposed to non-owners",
  );
  assert.match(
    service,
    /reportingCanSend && \(nextUsage \|\| nextDiagnostics\) \? crypto\.randomUUID\(\) : null/,
    "installation reporting identifiers must not be minted before reporting can send",
  );
});

test("public docs search uses the current static search hook", () => {
  const publicSrc = join(repositoryRoot, "frontend/public/src");
  const offenders = [];
  for (const file of collectSourceFiles(publicSrc)) {
    const source = readFileSync(file, "utf8");
    if (
      /\buseDocsSearch\b/.test(source) ||
      /\boramaStaticClient\b/.test(source) ||
      /\bstaticClient\b/.test(source)
    ) {
      offenders.push(relative(repositoryRoot, file));
    }
  }
  assert.match(
    readFileSync(join(repositoryRoot, "frontend/public/src/components/docs-search.tsx"), "utf8"),
    /from "fumadocs-core\/search\/client"/,
  );
  assert.deepEqual(
    offenders,
    [],
    `Use fumadocs-core's useStaticSearch API instead of deprecated search clients: ${offenders.join(", ")}`,
  );
});

test("motion stays on the v14 line without deprecated animation APIs", () => {
  for (const manifestPath of ["frontend/app/package.json", "frontend/shared/package.json"]) {
    const manifest = JSON.parse(readFileSync(join(repositoryRoot, manifestPath), "utf8"));
    assert.match(
      manifest.dependencies.motion,
      /^[~^]?14\./,
      `${manifestPath} must keep motion below v15`,
    );
  }
  const lockfile = readFileSync(join(repositoryRoot, "bun.lock"), "utf8");
  for (const [packageName, version] of [
    ["motion", "14.14.0"],
    ["framer-motion", "14.14.0"],
    ["motion-dom", "14.14.0"],
    ["motion-utils", "14.7.0"],
  ]) {
    assert.ok(
      lockfile.includes(`"${packageName}": ["${packageName}@${version}"`),
      `bun.lock must resolve ${packageName}@${version}`,
    );
  }
  assert.doesNotMatch(lockfile, /"motion": \["motion@15\./, "motion must not float to v15");
  const offenders = [];
  for (const root of ["frontend/app/src", "frontend/shared", "frontend/public/src"]) {
    for (const file of collectSourceFiles(join(repositoryRoot, root))) {
      const source = readFileSync(file, "utf8");
      if (
        /from "framer-motion/.test(source) ||
        /\buseElementScroll\b/.test(source) ||
        /\buseViewportScroll\b/.test(source) ||
        /\buseInvertedScale\b/.test(source)
      ) {
        offenders.push(relative(repositoryRoot, file));
      }
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `Use motion/react and current non-deprecated Motion APIs: ${offenders.join(", ")}`,
  );
});

test("text morphing is owned by the shared torph adapter", () => {
  const ownerPath = join(repositoryRoot, "frontend/shared/src/components/atoms/morphing-text.tsx");
  assert.ok(existsSync(ownerPath), "MorphingText must remain the canonical shared owner");
  const owner = readFileSync(ownerPath, "utf8");
  assert.match(owner, /from "torph\/react"/);
  assert.match(owner, /from "torph"/);

  const manifest = JSON.parse(
    readFileSync(join(repositoryRoot, "frontend/shared/package.json"), "utf8"),
  );
  assert.equal(manifest.exports["./morphing-text"], "./src/components/atoms/morphing-text.tsx");
  assert.ok(!("./rolling-count" in manifest.exports), "rolling-count must stay deleted");
  assert.ok(manifest.dependencies.torph, "frontend/shared must depend on torph");
  assert.equal(
    existsSync(join(repositoryRoot, "frontend/shared/src/components/atoms/rolling-count.tsx")),
    false,
    "the hand-rolled WAAPI implementation must stay deleted",
  );

  const offenders = [];
  for (const root of ["frontend/app/src", "frontend/shared/src"]) {
    for (const file of collectTypeScriptFiles(join(repositoryRoot, root))) {
      const source = readFileSync(file, "utf8");
      if (/\bRollingCount\b|rolling-count|data-value-roll/.test(source)) {
        offenders.push(relative(repositoryRoot, file));
      }
      if (file !== ownerPath && /from\s+["']torph(?:\/react)?["']/.test(source)) {
        offenders.push(`${relative(repositoryRoot, file)} imports torph directly`);
      }
    }
  }
  for (const root of ["frontend/app/src", "frontend/shared"]) {
    for (const entry of readdirSync(join(repositoryRoot, root), { recursive: true })) {
      if (!entry.endsWith(".css")) continue;
      const file = join(root, entry);
      if (readFileSync(join(repositoryRoot, file), "utf8").includes("data-value-roll")) {
        offenders.push(file);
      }
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `Text morphing must go through @medias/ui/morphing-text: ${offenders.join(", ")}`,
  );
});

test("analytics charts have no vendored chart exemptions", () => {
  assert.equal(
    existsSync(join(repositoryRoot, "frontend/app/src/components/evilcharts")),
    false,
    "vendored EvilCharts must stay deleted",
  );
  for (const file of [
    "vite.config.ts",
    "lint/knip.json",
    "lint/codebase-plugin.mjs",
    "lint/audit/ignore-patterns.ts",
    "frontend/app/src/lib/i18n.catalog.test.ts",
    "THIRD_PARTY_NOTICES.md",
  ]) {
    assert.doesNotMatch(
      readFileSync(join(repositoryRoot, file), "utf8"),
      /evilcharts/i,
      `${file} must not retain an EvilCharts exclusion or vendored notice`,
    );
  }
  assert.equal(
    readFileSync(join(repositoryRoot, "lint/codebase-plugin.mjs"), "utf8").includes(
      "vendoredPattern",
    ),
    false,
    "chart code must not have a blanket vendored lint exemption",
  );
});

test("router boundaries use redirects, route errors, and native preloading", () => {
  const indexRoute = readFileSync(
    join(repositoryRoot, "frontend/app/src/routes/index.tsx"),
    "utf8",
  );
  assert.match(indexRoute, /beforeLoad: redirectToPosts/);
  assert.doesNotMatch(indexRoute, /<Navigate\b/, "index route must redirect before render");
  const catchAllRoute = readFileSync(join(repositoryRoot, "frontend/app/src/routes/$.tsx"), "utf8");
  assert.match(catchAllRoute, /component: NotFoundPage/);
  assert.doesNotMatch(
    catchAllRoute,
    /<Navigate\b/,
    "catch-all route must not redirect during render",
  );
  for (const file of [
    "frontend/app/src/routes/_authenticated.tsx",
    "frontend/app/src/routes/_authenticated.posts.tsx",
    "frontend/app/src/routes/_authenticated.analytics.tsx",
    "frontend/app/src/routes/_authenticated.channels.tsx",
    "frontend/app/src/routes/_authenticated.queues.tsx",
    "frontend/app/src/routes/_authenticated.settings.tsx",
    "frontend/app/src/routes/channels/connect.tsx",
    "frontend/app/src/routes/device.tsx",
    "frontend/app/src/routes/invitations/accept.tsx",
  ]) {
    assert.match(
      readFileSync(join(repositoryRoot, file), "utf8"),
      /errorComponent,/,
      `${file} must keep errors inside its route boundary`,
    );
  }
  assert.equal(
    existsSync(join(repositoryRoot, "frontend/app/src/lib/preload-routes.ts")),
    false,
    "manual dashboard chunk preload maps must stay deleted",
  );
  const sidebar = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/primitives/sidebar-nav.tsx"),
    "utf8",
  );
  assert.match(sidebar, /router\s*\.preloadRoute/);
  assert.match(
    readFileSync(
      join(repositoryRoot, "frontend/app/src/components/layout/frontend-error-boundary.tsx"),
      "utf8",
    ),
    /lazyRouteComponent[\s\S]*route-error/,
  );
  const routeError = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/layout/route-error.tsx"),
    "utf8",
  );
  assert.match(routeError, /TranslationContext/);
  assert.doesNotMatch(routeError, /@\/lib\/i18n/);
  assert.doesNotMatch(sidebar, /dashboardRouteImports|preloadDashboardRoute/);
  const main = readFileSync(join(repositoryRoot, "frontend/app/src/main.tsx"), "utf8");
  assert.match(main, /defaultPreload: "intent"/);
  assert.match(main, /const queryClient = createAppQueryClient\(\)/);
  assert.match(main, /context: \{ queryClient \}/);
  assert.match(
    main,
    /<AppQueryProvider client=\{queryClient\}>[\s\S]*<RouterProvider router=\{router\} context=\{\{ queryClient \}\} \/>[\s\S]*<DevBox/,
  );
  assert.match(
    readFileSync(join(repositoryRoot, "frontend/app/src/routes/__root.tsx"), "utf8"),
    /createRootRouteWithContext<RouterAppContext>/,
  );
  const authenticatedRoute = readFileSync(
    join(repositoryRoot, "frontend/app/src/routes/_authenticated.tsx"),
    "utf8",
  );
  assert.match(authenticatedRoute, /ensureFreshAuthSession\(context\.queryClient\)/);
  assert.match(authenticatedRoute, /prefetchQuery\(brandProfilesQueryOptions/);
  assert.match(authenticatedRoute, /prefetchQuery\(\s*platformsQueryOptions/);
  assert.match(authenticatedRoute, /ensureQueryData\(\s*currentUserQueryOptions/);
  const postsRoute = readFileSync(
    join(repositoryRoot, "frontend/app/src/routes/_authenticated.posts.tsx"),
    "utf8",
  );
  assert.match(postsRoute, /validateSearch/);
  assert.match(postsRoute, /loaderDeps/);
  assert.match(postsRoute, /prefetchInfiniteQuery\(\s*postsInfiniteQueryOptions/);
  assert.doesNotMatch(
    postsRoute,
    /await context\.queryClient\.(ensureInfiniteQueryData|fetchInfiniteQuery)/,
  );
  assert.match(
    readFileSync(join(repositoryRoot, "frontend/app/src/lib/redirects.ts"), "utf8"),
    /throw redirect\(\{ to: "\/posts", replace: true \}\)/,
  );
});

test("app dialogs supply a localized close label", () => {
  for (const file of collectSourceFiles(join(repositoryRoot, "frontend/app/src"))) {
    if (!file.endsWith(".tsx")) continue;
    const code = readFileSync(file, "utf8");
    for (const [tag] of code.matchAll(/<CenterDialogContent\b(?:[^>]|(?<==)>)*>/g)) {
      if (tag.includes("close={false}")) {
        assert.match(code, /<CenterDialogClose label=\{t\(/, relative(repositoryRoot, file));
      } else {
        assert.match(tag, /\bcloseLabel=\{t\(/, relative(repositoryRoot, file));
      }
    }
  }
});

test("dashboard loading surfaces use one measured skeleton", () => {
  const files = [
    "frontend/app/src/components/auth/api-keys.tsx",
    "frontend/app/src/components/channels/channels-view.tsx",
    "frontend/app/src/components/channels/channel-assignment.tsx",
    "frontend/app/src/components/analytics/analytics-view.tsx",
    "frontend/app/src/app/(dashboard)/queues/page.tsx",
    "frontend/app/src/app/(dashboard)/settings/page.tsx",
    "frontend/app/src/components/settings/publishing-preferences-section.tsx",
    "frontend/app/src/components/settings/audit-log-table.tsx",
  ];
  for (const file of files) {
    const source = readFileSync(join(repositoryRoot, file), "utf8");
    const measuredSource =
      file === "frontend/app/src/components/analytics/analytics-view.tsx"
        ? readFileSync(
            join(
              repositoryRoot,
              "frontend/app/src/components/analytics/analytics-loading-skeleton.tsx",
            ),
            "utf8",
          )
        : source;
    assert.match(
      measuredSource,
      /@medias\/ui\/measured-skeleton/,
      `${file} must use MeasuredSkeleton`,
    );
    assert.doesNotMatch(source, /@medias\/ui\/skeleton/, `${file} must not import Skeleton`);
  }
});

test("the hand-built skeleton stays retired", () => {
  const read = (path) => readFileSync(join(repositoryRoot, path), "utf8");
  assert.ok(
    !existsSync(join(repositoryRoot, "frontend/shared/src/components/ui/skeleton.tsx")),
    "draw loading states with MeasuredSkeleton, not a shared Skeleton block",
  );
  assert.ok(!("./skeleton" in JSON.parse(read("frontend/shared/package.json")).exports));

  const stylesheets = ["frontend/app/src", "frontend/shared"].flatMap((root) =>
    readdirSync(join(repositoryRoot, root), { recursive: true })
      .filter((entry) => entry.endsWith(".css") && !entry.split("/").includes("node_modules"))
      .map((entry) => `${root}/${entry}`),
  );
  const boot = "frontend/app/src/app/globals.css";
  assert.ok(stylesheets.includes(boot));
  for (const file of stylesheets) {
    const placeholders = [
      ...read(file).matchAll(/@keyframes\s+([\w-]*(?:pulse|shimmer|skeleton)[\w-]*)/g),
    ];
    assert.deepEqual(
      placeholders.map((match) => match[1]),
      [],
      `${file}: MeasuredSkeleton is the only animated placeholder`,
    );
    if (file !== boot) assert.doesNotMatch(read(file), /ws-boot/, file);
  }

  const document = read("frontend/app/index.html");
  assert.doesNotMatch(
    document,
    /<i[\s>]|ws-boot-bar/,
    "the boot frame draws no placeholder shapes, so only one skeleton is ever seen",
  );
  const used = new Set([...document.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(" ")));
  const styled = new Set([...read(boot).matchAll(/\.(ws-boot[\w-]*)/g)].map((match) => match[1]));
  assert.deepEqual(
    [...styled].filter((name) => !used.has(name)),
    [],
    "boot styles exist only for markup in index.html",
  );
});

test("jsdom resolves an undici version inside its declared range", () => {
  const lockfile = readFileSync(join(repositoryRoot, "bun.lock"), "utf8");
  const declared = lockfile.match(
    /"jsdom": \["jsdom@[^"]+"[\s\S]*?"undici": "(\^(\d+)\.(\d+)\.(\d+))"/,
  );
  const resolved =
    lockfile.match(/"jsdom\/undici": \["undici@([^"@]+)"/) ??
    lockfile.match(/^ {4}"undici": \["undici@([^"@]+)"/m);
  assert.ok(declared, "bun.lock must preserve jsdom's declared undici range");
  assert.ok(resolved, "bun.lock must contain an undici resolution available to jsdom");
  const [major, minor, patch] = resolved[1].split(".").map(Number);
  const [requiredMajor, requiredMinor, requiredPatch] = declared.slice(2).map(Number);
  assert.ok(
    major === requiredMajor &&
      (minor > requiredMinor || (minor === requiredMinor && patch >= requiredPatch)),
    `jsdom undici ${resolved[1]} does not satisfy ${declared[1]}`,
  );
});

test("the public site leaves the Node prerender environment unbundled in dev", async () => {
  const { default: config } = await import("../frontend/public/astro.config.mjs");
  const plugin = config.vite.plugins
    .flat()
    .find((candidate) => candidate.name === "medias:unbundled-node-prerender");

  assert.equal(plugin?.apply, "serve");
  assert.equal(plugin.enforce, "pre");
  assert.deepEqual(plugin.configEnvironment("prerender"), {
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  assert.equal(plugin.configEnvironment("ssr"), undefined);
});

test("local development runs on alchemy dev, not on wrangler", () => {
  const tracked = execFileSync("git", ["ls-files", "-z"], {
    cwd: repositoryRoot,
    encoding: "utf8",
  })
    .split("\0")
    .filter((path) => path && existsSync(join(repositoryRoot, path)));
  const read = (path) => readFileSync(join(repositoryRoot, path), "utf8");

  assert.deepEqual(
    tracked.filter((path) => /(?:^|\/)wrangler\.local[^/]*\.jsonc$/.test(path)),
    [],
    "add local settings to infra/alchemy/local-stack.ts, not to a Wrangler config",
  );
  assert.deepEqual(
    tracked
      .filter((path) => /(?:^|\/)package\.json$/.test(path))
      .filter((path) => /"[^"\n]*": "[^"\n]*\bwrangler (?:dev|types)\b/.test(read(path))),
    [],
    "start local services with scripts/cloudflare-local/dev-stack.sh",
  );
  const renameWarnings = /^scripts\/cloudflare-local\/doctor(?:\.test)?\.sh$/;
  assert.deepEqual(
    tracked
      .filter((path) => /^(?:\.env\.example|Makefile|\.github\/|scripts\/|frontend\/)/.test(path))
      .filter((path) => !renameWarnings.test(path) && read(path).includes("WRANGLER_DEV_")),
    [],
    "WRANGLER_DEV_* is not read any more; use the names in .env.example",
  );
  assert.ok(
    read(".dockerignore").split("\n").includes("**/.alchemy"),
    ".alchemy holds local secrets; keep it out of image build contexts",
  );
});

const testDoubleExportName = /^(?:Fake[A-Z]\w*|createFake\w+|create\w+Test)$/;
const remainingTestDoubleExports = new Set([
  "packages/reporting/src/index.ts:FakeDeliveryReceipt",
  "packages/reporting/src/index.ts:FakePendingReportRecord",
  "packages/reporting/src/index.ts:FakeReportingStore",
  "packages/reporting/src/index.ts:createFakeReportingRepository",
  "packages/reporting/src/index.ts:createReportingServiceTest",
  "packages/reporting/src/repository.ts:FakeDeliveryReceipt",
  "packages/reporting/src/repository.ts:FakePendingReportRecord",
  "packages/reporting/src/repository.ts:FakeReportingStore",
  "packages/reporting/src/repository.ts:createFakeReportingRepository",
  "packages/reporting/src/service.ts:createReportingServiceTest",
  "packages/storage/src/index.ts:createStorageServiceTest",
  "packages/storage/src/service.ts:createStorageServiceTest",
  "workers/api/src/effect/services/current-user.ts:createCurrentUserServiceTest",
  "workers/api/src/repositories/oauth-connection-repository.ts:FakeOAuthConnectionStore",
  "workers/api/src/repositories/oauth-connection-repository.ts:FakeOAuthPlatformAccount",
  "workers/api/src/repositories/oauth-connection-repository.ts:createFakeOAuthConnectionRepository",
  "workers/automation/src/effect/index.ts:createPublishQueueResolverTest",
  "workers/automation/src/effect/index.ts:createQueuePublisherTest",
  "workers/automation/src/effect/services.ts:createPublishQueueResolverTest",
  "workers/automation/src/effect/services.ts:createQueuePublisherTest",
  "workers/automation/src/repositories/outbox-repository.ts:FakeOutboxEvent",
  "workers/automation/src/repositories/outbox-repository.ts:FakeOutboxStore",
  "workers/automation/src/repositories/outbox-repository.ts:createFakeOutboxRepository",
  "workers/automation/src/repositories/usage-reconciliation-repository.ts:FakeUsageReconciliationStore",
  "workers/automation/src/repositories/usage-reconciliation-repository.ts:createFakeUsageReconciliationRepository",
]);

function testDoubleExports() {
  const found = [];
  for (const workspace of ["packages", "workers", "frontend"]) {
    for (const project of readdirSync(join(repositoryRoot, workspace))) {
      const sourceRoot = join(repositoryRoot, workspace, project, "src");
      if (!existsSync(sourceRoot)) continue;
      for (const file of collectSourceFiles(sourceRoot)) {
        const source = readFileSync(file, "utf8");
        const names = [
          ...Array.from(
            source.matchAll(
              /export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|class|interface|type)\s+(\w+)/g,
            ),
            (match) => match[1],
          ),
          ...Array.from(source.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)).flatMap((match) =>
            match[1].split(",").map((part) =>
              part
                .trim()
                .replace(/^type\s+/, "")
                .split(/\s+as\s+/)
                .pop(),
            ),
          ),
        ];
        for (const name of names) {
          if (name && testDoubleExportName.test(name)) {
            found.push(`${relative(repositoryRoot, file)}:${name}`);
          }
        }
      }
    }
  }
  return found.sort();
}

test("production src exports no new test doubles", () => {
  const found = testDoubleExports();
  assert.deepEqual(
    found.filter((entry) => !remainingTestDoubleExports.has(entry)),
    [],
    "Move fakes and create*Test helpers into test-support/ or test/",
  );
  assert.deepEqual(
    [...remainingTestDoubleExports].filter((entry) => !found.includes(entry)),
    [],
    "Remove relocated test doubles from remainingTestDoubleExports",
  );
});

test("drawer and composer scroll areas are positioned", () => {
  const files = [
    join(repositoryRoot, "frontend/shared/src/components/ui/side-dialog.tsx"),
    ...collectSourceFiles(join(repositoryRoot, "frontend/app/src/components/composer")),
  ];
  const found = files.flatMap((file) =>
    Array.from(readFileSync(file, "utf8").matchAll(/"([^"\n]*)"/g), (match) => match[1])
      .filter((classes) => /(?:^|\s|:)overflow-(?:y-)?(?:auto|scroll)(?:\s|$)/.test(classes))
      .filter((classes) => !/(?:^|\s)(?:relative|absolute|fixed|sticky)(?:\s|$)/.test(classes))
      .map((classes) => `${relative(repositoryRoot, file)}: ${classes}`),
  );
  assert.deepEqual(
    found,
    [],
    "Add `relative`: hidden form controls escape an unpositioned scroller and stretch the drawer",
  );
});

test("toolbar popups share one morphing surface instead of opening their own", () => {
  const separate = collectSourceFiles(join(repositoryRoot, "frontend/app/src"))
    .filter((file) => {
      const source = readFileSync(file, "utf8");
      return (
        /<TopToolbar(Filters)?[\s/>]/.test(source) &&
        /\b(PopoverTrigger|DropdownMenuTrigger)\b/.test(source)
      );
    })
    .map((file) => relative(repositoryRoot, file));
  assert.deepEqual(separate, [], "Pass a MorphPanel to the toolbar's MorphPopover instead");
});

test("every stored interface preference is one that revoking consent clears", () => {
  const consent = readFileSync(join(repositoryRoot, "frontend/shared/cookie-consent.ts"), "utf8");
  const listed = (name) =>
    [...consent.match(new RegExp(`${name} = \\[([\\s\\S]*?)\\]`))[1].matchAll(/"([^"]+)"/g)].map(
      (match) => match[1],
    );
  const keys = listed("functionalStorageKeys");
  const prefixes = listed("functionalStoragePrefixes");
  const unlisted = collectSourceFiles(join(repositoryRoot, "frontend/app/src")).flatMap((file) => {
    const source = readFileSync(file, "utf8");
    return [...source.matchAll(/useFunctionalPreference\((?:"([^"]+)"|([A-Z_]+))\)/g)].flatMap(
      ([, literal, constant]) => {
        const key = literal ?? source.match(new RegExp(`const ${constant} = "([^"]+)"`))?.[1];
        const cleared = keys.includes(key) || prefixes.some((prefix) => key?.startsWith(prefix));
        return cleared ? [] : [`${relative(repositoryRoot, file)}: ${key}`];
      },
    );
  });
  assert.deepEqual(unlisted, [], "Add the key to functionalStorageKeys in cookie-consent.ts");
});

test("the resizable sidebar opens and folds at the widths the tokens name", () => {
  const tokens = readFileSync(join(repositoryRoot, "frontend/shared/tokens.css"), "utf8");
  const split = readFileSync(
    join(repositoryRoot, "frontend/shared/src/components/ui/sidebar-split.tsx"),
    "utf8",
  );
  const token = (name) => tokens.match(new RegExp(`--${name}: (\\d+)px`))[1];
  assert.match(split, new RegExp(`collapsed: ${token("workspace-sidebar-collapsed-width")},`));
  assert.match(split, new RegExp(`initial: ${token("workspace-sidebar-width")},`));
});

test("a sortable table keeps its column widths whatever it is sorted by", () => {
  const sources = collectSourceFiles(join(repositoryRoot, "frontend/app/src"));
  const sortable = sources.filter((file) =>
    readFileSync(file, "utf8").includes("<SortableTableHead"),
  );
  const tables = sortable.flatMap((file) => {
    if (readFileSync(file, "utf8").includes("<Table ")) return [file];
    const imported = `from "./${basename(file, ".tsx")}"`;
    return sources.filter((owner) => readFileSync(owner, "utf8").includes(imported));
  });
  const shifting = tables.filter((file) => {
    const source = readFileSync(file, "utf8");
    return source.includes("table-auto") || !source.includes("<colgroup");
  });
  assert.ok(tables.length >= sortable.length);
  assert.deepEqual(
    shifting.map((file) => relative(repositoryRoot, file)),
    [],
    "Give the table a <colgroup> and leave it table-fixed",
  );
});

test("the posts table never forces a sideways scroll", () => {
  const posts = join(repositoryRoot, "frontend/app/src/components/posts");
  const forced = collectSourceFiles(posts).filter(
    (file) =>
      basename(file).startsWith("post-table-") && readFileSync(file, "utf8").includes("min-w-["),
  );
  assert.deepEqual(
    forced.map((file) => relative(repositoryRoot, file)),
    [],
    "Lay the columns out by the table's width in post-table-layout.ts instead",
  );
});

test("no layout demands more width than a phone has", () => {
  const widest = 288;
  const forced = ["frontend/app/src", "frontend/shared/src"].flatMap((root) =>
    collectSourceFiles(join(repositoryRoot, root))
      .filter((file) => !file.includes(".test.") && !file.includes("/devbox/"))
      .flatMap((file) =>
        Array.from(
          readFileSync(file, "utf8").matchAll(
            /(?<![\w-])min-w-(?:(\d+(?:\.\d+)?)|\[(\d+(?:\.\d+)?)(px|rem)\]|(?:xs|sm|md|lg|[2-7]?xl))(?![\w-])/g,
          ),
        )
          .filter(([, steps, value, unit]) => {
            if (steps) return steps * 4 > widest;
            if (value) return value * (unit === "rem" ? 16 : 1) > widest;
            return true;
          })
          .map(([utility]) => `${relative(repositoryRoot, file)}: ${utility}`),
      ),
  );
  assert.deepEqual(forced, [], "Reflow by the container's width instead of scrolling sideways");
});

test("a menu's sliding highlight follows the pointer", () => {
  const still = ["frontend/shared/src", "frontend/app/src"].flatMap((root) =>
    collectSourceFiles(join(repositoryRoot, root)).flatMap((file) => {
      const highlights = readFileSync(file, "utf8").matchAll(/<SlidingHighlight\b[^<]*?\/>/g);
      return Array.from(highlights, ([element]) => element)
        .filter((element) => element.includes("[data-menu-item]"))
        .filter((element) => !element.includes("deferUntilInteraction"))
        .map(() => relative(repositoryRoot, file));
    }),
  );
  assert.deepEqual(still, [], "A listbox never marks a hovered item; pass deferUntilInteraction");
});

test("a paged posts view draws the current page, not every loaded post", () => {
  const source = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/posts/posts-view.tsx"),
    "utf8",
  );
  const paged = [
    ...source.matchAll(/<Post(?:Table|Grid|GridCard)View\b[\s\S]*?\bposts=\{(\w+)\}/g),
  ];
  assert.equal(paged.length, 2);
  assert.deepEqual(
    paged.map(([, posts]) => posts),
    ["visiblePosts", "visiblePosts"],
  );
});

test("hovering the analytics chart does not redraw the whole overview", () => {
  const panels = readFileSync(
    join(repositoryRoot, "frontend/app/src/components/analytics/analytics-panels.tsx"),
    "utf8",
  );
  const overview = panels.slice(
    panels.indexOf("export function AnalyticsOverviewPanel("),
    panels.indexOf("export function AnalyticsBreakdownPanel("),
  );
  assert.match(overview, /<PerformanceSection\b/);
  assert.doesNotMatch(
    overview,
    /usePerformance\(/,
    "Chart hover state belongs in PerformanceSection, beside the chart and its readouts",
  );
});

test("frontend animations never settle state through transitionEnd", () => {
  const roots = ["frontend/app/src", "frontend/shared/src", "frontend/public/src"];
  const offenders = roots
    .flatMap((root) => collectSourceFiles(join(repositoryRoot, root)))
    .flatMap((file) =>
      /\btransitionEnd\s*:/.test(readFileSync(file, "utf8"))
        ? [relative(repositoryRoot, file)]
        : [],
    );
  assert.deepEqual(
    offenders,
    [],
    "Motion still applies transitionEnd after its animation is interrupted; keep that state in React",
  );
});

test("permission denials wait for the workspace to load", () => {
  for (const file of collectSourceFiles(join(repositoryRoot, "frontend/app/src"))) {
    if (!file.endsWith(".tsx")) continue;
    const source = readFileSync(file, "utf8");
    if (!source.includes("You do not have permission")) continue;
    assert.match(
      source,
      /workspace\.isLoading/,
      `${relative(repositoryRoot, file)} must not deny access before the workspace loads`,
    );
  }
});

test("copyable API requests target the API origin, not the page origin", () => {
  for (const file of collectSourceFiles(join(repositoryRoot, "frontend/app/src"))) {
    const source = readFileSync(file, "utf8");
    if (!/CurlCommand|buildLogsRequestUrl/.test(source)) continue;
    assert.doesNotMatch(
      source,
      /location\.origin/,
      `${relative(repositoryRoot, file)} must use getApiBaseUrl()`,
    );
  }
});

test("app and shared stylesheets declare no looping animation", () => {
  const stylesheets = (root) =>
    readdirSync(join(repositoryRoot, root), { recursive: true })
      .filter((entry) => entry.endsWith(".css") && !entry.split("/").includes("node_modules"))
      .map((entry) => join(root, entry));
  const looping = [...stylesheets("frontend/app/src"), ...stylesheets("frontend/shared")].filter(
    (path) => /animation[^;]*\binfinite\b/.test(readFileSync(join(repositoryRoot, path), "utf8")),
  );
  assert.deepEqual(
    looping,
    [],
    "loop with an animate-* utility and its motion-reduce:animate-none variant instead",
  );
});

test("only a lone island action leans toward the pointer", () => {
  const leaning = collectSourceFiles(join(repositoryRoot, "frontend/app/src"))
    .filter((file) => readFileSync(file, "utf8").includes("DynamicIslandMagnet"))
    .map((file) => relative(repositoryRoot, file));
  assert.deepEqual(
    leaning,
    ["frontend/app/src/components/layout/page-island.tsx"],
    "use IslandAction, which holds still when it shares the island with other controls",
  );
});

test("pages that load inside the workspace shell are marked as inside it", () => {
  const layout = readFileSync(
    join(repositoryRoot, "frontend/app/src/app/(dashboard)/layout.tsx"),
    "utf8",
  );
  assert.match(
    layout,
    /<InsideShellContext\.Provider value>\{children \?\? <Outlet \/>\}<\/InsideShellContext\.Provider>/,
    "without it a lazy page draws the full-screen skeleton, a second sidebar, inside itself",
  );
});

test("dashed create cards are the shared CreateSlot", () => {
  const handBuilt = collectSourceFiles(join(repositoryRoot, "frontend/app/src"))
    .filter((file) =>
      /<Button\b(?:(?!<\/?Button\b)[\s\S]){0,600}?border-dashed/.test(readFileSync(file, "utf8")),
    )
    .map((file) => relative(repositoryRoot, file));
  assert.deepEqual(handBuilt, [], "use CreateSlot from @medias/ui/create-slot");
});

test("scroll areas leave the bottom island only the room it takes", () => {
  const handSet = collectSourceFiles(join(repositoryRoot, "frontend/app/src"))
    .filter((file) => !file.endsWith("posts-drawer.tsx"))
    .filter((file) => /\bpb-(16|20|24)\b/.test(readFileSync(file, "utf8")))
    .map((file) => relative(repositoryRoot, file));
  assert.deepEqual(handSet, [], "use the pb-island utility");
});
