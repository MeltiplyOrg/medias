import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import * as Test from "@alchemy.run/test/Bun";
import { inMemoryState } from "alchemy";
import { isPropExpr } from "alchemy/Output";
import * as Effect from "effect/Effect";

import {
  defaultEdgeConfig,
  hostnameFromAppUrl,
  managesZoneSecurity,
  operatorAccessResources,
  operatorAccessSettings,
  protectedAppHostnames,
  protectedHostExpression,
  providerMediaCacheSnippetResources,
  rateLimitExpression,
  rateLimitRequestsPerMinute,
  zoneSecurityResources,
  type EdgeConfig,
} from "./edge";
import { providerMediaCacheSnippetCode } from "./provider-media-cache-snippet";
import { parseStageName } from "./stages";

process.env.CLOUDFLARE_API_TOKEN ??= "edge-test-token";
process.env.CLOUDFLARE_ACCOUNT_ID ??= "00000000000000000000000000000000";
import { cloudflareStandIn } from "./cloudflare-stand-in";
import { mediasProviders } from "./stack";
import { planForTest, propsOf, resourceFqn } from "./test-support/plan-test";

const stageName = "dev_openbot";
const harness = Test.make({
  providers: mediasProviders,
  state: inMemoryState(),
  dev: true,
  sidecar: false,
  stage: stageName,
});

const zoneId = "00000000000000000000000000000000";

const standIn = cloudflareStandIn();
const realFetch = globalThis.fetch;
beforeAll(() => {
  spyOn(globalThis, "fetch").mockImplementation(standIn.fetch);
});

afterAll(() => {
  globalThis.fetch = realFetch;
});

const staging = parseStageName("staging");
const production = parseStageName("production");

const securityConfig = {
  ...defaultEdgeConfig,
  zoneId,
  protectedAppHostnames: {
    staging: "staging.medias.meltiply.com",
    production: "medias.meltiply.com",
  },
  managedWafRulesetId: "efb7b8c9492944658a3d0f3c8f4a5e6d",
  rateLimitRequestsPerMinute: 240,
} satisfies EdgeConfig;

test("edge helpers match the established host, rate-limit, and ownership expressions", () => {
  expect(hostnameFromAppUrl("https://staging.medias.meltiply.com")).toBe(
    "staging.medias.meltiply.com",
  );
  expect(() => hostnameFromAppUrl("https://staging.medias.meltiply.com/path")).toThrow(
    "without credentials",
  );
  expect(managesZoneSecurity(staging, {})).toBe(true);
  expect(managesZoneSecurity(production, {})).toBe(false);
  expect(managesZoneSecurity(production, { manageZoneSecurity: true })).toBe(true);

  const hostnames = {
    production: "medias.meltiply.com",
    staging: "staging.medias.meltiply.com",
  };
  expect(protectedHostExpression({ staging: "staging.medias.meltiply.com" })).toBe(
    'http.host eq "staging.medias.meltiply.com"',
  );
  expect(protectedHostExpression(hostnames)).toBe(
    'http.host in {"medias.meltiply.com" "staging.medias.meltiply.com"}',
  );
  expect(rateLimitExpression(hostnames)).toBe(
    '(http.host in {"medias.meltiply.com" "staging.medias.meltiply.com"} and starts_with(http.request.uri.path, "/api/"))',
  );
  expect(rateLimitRequestsPerMinute({ rateLimitRequestsPerMinute: 240 })).toBe(240);
  expect(() => rateLimitRequestsPerMinute({ rateLimitRequestsPerMinute: 0 })).toThrow(
    "positive integer",
  );
  expect(() => rateLimitRequestsPerMinute({ rateLimitRequestsPerMinute: 1.5 })).toThrow(
    "positive integer",
  );
});

test("zone security coverage validates exact stage coverage", () => {
  expect(protectedAppHostnames(production, "medias.meltiply.com", securityConfig)).toEqual(
    securityConfig.protectedAppHostnames,
  );
  expect(() =>
    protectedAppHostnames(production, "other.medias.meltiply.com", securityConfig),
  ).toThrow("exact app hostname");
  expect(() =>
    protectedAppHostnames(staging, "staging.medias.meltiply.com", {
      protectedAppHostnames: { staging: "bad_hostname" },
    }),
  ).toThrow("bare lowercase DNS hostnames");
});

test("operator Access settings reject empty and wildcard email domains", () => {
  expect(operatorAccessSettings(undefined)).toBeUndefined();
  expect(
    operatorAccessSettings({
      enabled: true,
      hostname: "ops.medias.meltiply.com",
      emailDomains: ["example.com", "team.example.com", "example.com"],
    }),
  ).toEqual({
    emailDomains: ["example.com", "team.example.com"],
    hostname: "ops.medias.meltiply.com",
  });
  for (const emailDomains of [[], ["*"], ["*.example.com"], [""], ["EXAMPLE.COM"]]) {
    expect(() =>
      operatorAccessSettings({
        enabled: true,
        hostname: "ops.medias.meltiply.com",
        emailDomains,
      }),
    ).toThrow("non-wildcard email domains");
  }
});

harness.test.provider(
  "operator Access plan matches the established application and email-domain-only policy",
  (stack) =>
    Effect.gen(function* () {
      const plan = yield* planForTest(
        stack,
        operatorAccessResources(staging, {
          enabled: true,
          hostname: "ops.staging.medias.meltiply.com",
          emailDomains: ["example.com", "team.example.com"],
          tags: ["environment:staging", "service:operator"],
        }),
      );
      const policy = propsOf(plan.resources["OperatorAccessPolicy"]);
      expect(policy).toMatchObject({
        name: "Medias Staging Operations operators",
        decision: "allow",
        include: [
          { emailDomain: { domain: "example.com" } },
          { emailDomain: { domain: "team.example.com" } },
        ],
        sessionDuration: "8h",
      });
      expect(JSON.stringify(policy.include)).not.toContain("everyone");
      const application = propsOf(plan.resources["OperatorAccessApplication"]);
      expect(application).toMatchObject({
        name: "Medias Staging Operations",
        domain: "ops.staging.medias.meltiply.com",
        type: "self_hosted",
        sessionDuration: "8h",
        autoRedirectToIdentity: true,
        enableBindingCookie: true,
        httpOnlyCookieAttribute: true,
        optionsPreflightBypass: false,
        sameSiteCookieAttribute: "strict",
        tags: ["environment:staging", "service:operator"],
      });
      expect(application.policies).toHaveLength(1);
    }),
  { timeout: 30_000 },
);

harness.test.provider(
  "zone owner declares rate-limit and managed-WAF entrypoint rules with established parity",
  (stack) =>
    Effect.gen(function* () {
      const plan = yield* planForTest(
        stack,
        zoneSecurityResources(staging, securityConfig, "staging.medias.meltiply.com"),
      );
      const rateLimit = propsOf(plan.resources["ZoneRateLimitRuleset"]);
      expect(rateLimit).toMatchObject({
        phase: "http_ratelimit",
        name: "Medias API rate controls",
        description: "Bound per-IP limit for the protected API surfaces.",
      });
      expect(rateLimit.rules).toEqual([
        {
          action: "block",
          description: "Block sustained API request bursts.",
          enabled: true,
          expression:
            '(http.host in {"medias.meltiply.com" "staging.medias.meltiply.com"} and starts_with(http.request.uri.path, "/api/"))',
          ref: "medias-api-per-ip",
          ratelimit: {
            characteristics: ["cf.colo.id", "ip.src"],
            mitigationTimeout: 60,
            period: 60,
            requestsPerPeriod: 240,
            requestsToOrigin: true,
          },
        },
      ]);
      const waf = propsOf(plan.resources["ZoneManagedWafRuleset"]);
      expect(waf).toMatchObject({
        phase: "http_request_firewall_managed",
        name: "Medias managed WAF",
        description: "Cloudflare managed protections for the protected apps.",
      });
      expect(waf.rules).toEqual([
        {
          action: "execute",
          description: "Execute the approved Cloudflare managed ruleset.",
          enabled: true,
          expression: 'http.host in {"medias.meltiply.com" "staging.medias.meltiply.com"}',
          ref: "medias-managed-waf",
          actionParameters: { id: "efb7b8c9492944658a3d0f3c8f4a5e6d" },
        },
      ]);
    }),
  { timeout: 30_000 },
);

harness.test.provider(
  "non-owning stages do not claim zone-shared security entrypoints",
  (stack) =>
    Effect.gen(function* () {
      const plan = yield* planForTest(
        stack,
        zoneSecurityResources(production, securityConfig, "medias.meltiply.com"),
      );
      expect(plan.resources["ZoneRateLimitRuleset"]).toBeUndefined();
      expect(plan.resources["ZoneManagedWafRuleset"]).toBeUndefined();
    }),
  { timeout: 30_000 },
);

harness.test.provider(
  "zone owner declares the provider-media cache Snippet only when enabled",
  (stack) =>
    Effect.gen(function* () {
      const plan = yield* planForTest(
        stack,
        zoneSecurityResources(
          staging,
          { ...securityConfig, providerMediaCacheSnippet: true },
          "staging.medias.meltiply.com",
        ),
      );
      const snippet = propsOf(plan.resources["ProviderMediaCacheSnippet"]);
      expect(snippet).toMatchObject({
        name: "medias_provider_media_cache",
        zoneId,
      });
      expect(snippet.mainModule).toBeUndefined();
      expect(String(snippet.code)).toContain(
        "export default { fetch: providerMediaCacheSnippetFetch }",
      );
      const rules = propsOf(plan.resources["ProviderMediaCacheSnippetRules"]);
      expect(rules.zoneId).toBe(zoneId);
      expect(rules.rules).toMatchObject([
        {
          expression:
            '(http.host eq "staging.medias.meltiply.com" and starts_with(http.request.uri.path, "/api/v1/provider-media/") and http.request.method eq "GET")',
          enabled: true,
          description: "Cache validated provider-media responses before Worker execution.",
        },
      ]);
      const snippetName = (rules.rules as { snippetName: unknown }[])[0]?.snippetName;
      expect(isPropExpr(snippetName)).toBe(true);
      if (isPropExpr(snippetName)) {
        expect(snippetName.identifier).toBe("name");
        expect(resourceFqn(snippetName.expr)).toBe("ProviderMediaCacheSnippet");
      }

      const disabled = yield* planForTest(
        stack,
        zoneSecurityResources(staging, securityConfig, "staging.medias.meltiply.com"),
      );
      expect(disabled.resources["ProviderMediaCacheSnippet"]).toBeUndefined();
      expect(disabled.resources["ProviderMediaCacheSnippetRules"]).toBeUndefined();
    }),
  { timeout: 30_000 },
);

harness.test.provider(
  "provider-media cache Snippet deploys and destroys through the zone API",
  (stack) =>
    Effect.gen(function* () {
      const output = yield* Effect.orDie(
        stack.deploy(
          providerMediaCacheSnippetResources(
            staging,
            { ...securityConfig, providerMediaCacheSnippet: true },
            "staging.medias.meltiply.com",
          ),
        ),
      );
      try {
        expect(output?.snippet).toMatchObject({
          mainModule: "snippet.js",
          name: "medias_provider_media_cache",
          zoneId,
        });
        expect(standIn.snippets.get(zoneId)?.get("medias_provider_media_cache")).toMatchObject({
          code: providerMediaCacheSnippetCode,
          mainModule: "snippet.js",
        });
        expect(output?.rules).toMatchObject({
          rules: [
            {
              description: "Cache validated provider-media responses before Worker execution.",
              enabled: true,
              expression:
                '(http.host eq "staging.medias.meltiply.com" and starts_with(http.request.uri.path, "/api/v1/provider-media/") and http.request.method eq "GET")',
              snippetName: "medias_provider_media_cache",
            },
          ],
          zoneId,
        });
      } finally {
        yield* Effect.orDie(stack.destroy());
      }
    }),
  { timeout: 30_000 },
);

harness.test.provider(
  "managed WAF remains absent without an approved managed ruleset id",
  (stack) =>
    Effect.gen(function* () {
      const { managedWafRulesetId: _managedWafRulesetId, ...withoutWaf } = securityConfig;
      const plan = yield* planForTest(
        stack,
        zoneSecurityResources(staging, withoutWaf, "staging.medias.meltiply.com"),
      );
      expect(plan.resources["ZoneRateLimitRuleset"]).toBeDefined();
      expect(plan.resources["ZoneManagedWafRuleset"]).toBeUndefined();
    }),
  { timeout: 30_000 },
);
