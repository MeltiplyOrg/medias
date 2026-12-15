import { describe, expect, it } from "vite-plus/test";

import { loadLanguage } from "./i18n";
import {
  isAllowedOAuthAuthorizationUrl,
  oauthOutcomeMessage,
  platformDisplayName,
} from "./platforms";

describe("platformDisplayName", () => {
  it.each([
    ["tiktok", "TikTok"],
    ["youtube", "YouTube"],
    ["instagram", "Instagram"],
    ["facebook", "Facebook"],
    ["threads", "Threads"],
    ["unknown", "unknown"],
    ["constructor", "constructor"],
    ["__proto__", "__proto__"],
    ["toString", "toString"],
  ])("the platform %s", (platform, name) => {
    expect(platformDisplayName(platform)).toEqual(name);
  });
});

describe("oauthOutcomeMessage", () => {
  it.each([
    ["connected", "YouTube connected successfully."],
    [
      "connection_failed",
      "YouTube authorization succeeded, but the account could not be saved. Try connecting again.",
    ],
    ["consent_denied", "YouTube connection was cancelled before permission was granted."],
    [
      "missing_code",
      "YouTube connection could not be completed because the provider omitted its code.",
    ],
    [
      "provider_error",
      "YouTube connection could not be completed because the provider rejected the exchange.",
    ],
    ["provider_unavailable", "YouTube connection is not available yet."],
    [
      "select_account",
      "YouTube authorization requires choosing an account before the Channel can be connected. Start connecting again.",
    ],
    [
      "selection_required",
      "YouTube authorization did not identify a single publishing account. Choose the intended account in the provider and try again.",
    ],
    [
      "state_invalid",
      "YouTube connection expired or could not be verified. Start again when the provider is available.",
    ],
  ])("the %s outcome", (outcome, message) => {
    expect(oauthOutcomeMessage(outcome, "youtube")).toEqual(message);
  });

  it("returns no message without an outcome", () => {
    expect(oauthOutcomeMessage(null, "youtube")).toEqual(null);
  });

  it.each(["", "unknown", "constructor", "toString", "__proto__"])(
    "bounds the unrecognized %s outcome",
    (outcome) => {
      expect(oauthOutcomeMessage(outcome, "youtube")).toEqual(
        "The provider connection ended with an unrecognized result. Start connecting again.",
      );
    },
  );

  it.each([
    ["missing", null],
    ["unknown", "not-a-real-provider"],
  ])("uses a bounded provider name when the provider is %s", (_example, provider) => {
    const message = oauthOutcomeMessage("consent_denied", provider);
    expect(message).toEqual("The provider connection was cancelled before permission was granted.");
    expect(message).not.toContain("not-a-real-provider");
  });

  it("translates the bounded provider name", async () => {
    await loadLanguage("es");

    const message = oauthOutcomeMessage("connected", "not-a-real-provider", "es");

    expect(message).toEqual("El proveedor se conectó correctamente.");
    expect(message).not.toContain("not-a-real-provider");
  });
});

describe("isAllowedOAuthAuthorizationUrl", () => {
  it("allows https authorization URLs from any app origin", () => {
    expect(
      isAllowedOAuthAuthorizationUrl(
        new URL("https://accounts.google.com/o/oauth2/v2/auth"),
        new URL("https://medias.meltiply.com/channels"),
      ),
    ).toBe(true);
  });

  it("allows loopback http authorization URLs only when the app itself is on loopback", () => {
    expect(
      isAllowedOAuthAuthorizationUrl(
        new URL("http://127.0.0.1:4113/v2/auth/authorize/"),
        new URL("http://127.0.0.1:3000/channels"),
      ),
    ).toBe(true);
    expect(
      isAllowedOAuthAuthorizationUrl(
        new URL("http://localhost:4113/v2/auth/authorize/"),
        new URL("http://localhost:3000/channels"),
      ),
    ).toBe(true);
  });

  it.each([
    [
      "remote http URL from loopback app",
      "http://example.com/oauth/authorize",
      "http://127.0.0.1:3000/channels",
    ],
    [
      "loopback http URL from production app",
      "http://127.0.0.1:4113/v2/auth/authorize/",
      "https://medias.meltiply.com/channels",
    ],
    ["javascript URL from loopback app", "javascript:alert(1)", "http://127.0.0.1:3000/channels"],
  ])("rejects %s", (_label, authorizationUrl, currentUrl) => {
    expect(isAllowedOAuthAuthorizationUrl(new URL(authorizationUrl), new URL(currentUrl))).toBe(
      false,
    );
  });
});
