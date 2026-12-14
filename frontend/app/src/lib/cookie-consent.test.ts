// @vitest-environment jsdom

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  consentCookieName,
  hasCookieConsent,
  readCookieConsent,
  readFunctionalStorage,
  subscribeCookieConsent,
  writeCookieConsent,
  writeFunctionalStorage,
} from "@medias/ui/cookie-consent";

beforeAll(() => {
  readCookieConsent();
});

beforeEach(() => {
  document.cookie = `${consentCookieName}=; Path=/; Max-Age=0`;
  document.cookie = "medias-theme=; Path=/; Max-Age=0";
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = `${consentCookieName}=; Path=/; Max-Age=0`;
  document.cookie = "medias-theme=; Path=/; Max-Age=0";
  window.localStorage.clear();
});

describe("optional cookie and storage consent", () => {
  it("does not read or write optional preference values before a choice", () => {
    window.localStorage.setItem("medias.theme", "dark");
    const get = vi.spyOn(Storage.prototype, "getItem");
    const set = vi.spyOn(Storage.prototype, "setItem");
    expect(readFunctionalStorage("medias.theme")).toBeNull();
    writeFunctionalStorage("medias.language", "es");
    expect(get).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(hasCookieConsent("functional")).toBe(false);
  });

  it("allows only the accepted optional purpose and remembers an explicit rejection", () => {
    writeCookieConsent({ functional: true });
    writeFunctionalStorage("medias.theme", "dark");
    expect(readFunctionalStorage("medias.theme")).toBe("dark");
    expect(hasCookieConsent("functional")).toBe(true);
    writeCookieConsent({ functional: false });
    expect(readFunctionalStorage("medias.theme")).toBeNull();
    expect(hasCookieConsent("functional")).toBe(false);
    expect(readCookieConsent()).toEqual({ functional: false });
  });

  it("keeps a saved decision that still carries retired category fields", () => {
    const record = {
      v: 1,
      functional: true,
      analytics: false,
      marketing: false,
      expires: Date.now() + 10000,
    };
    document.cookie = `${consentCookieName}=${encodeURIComponent(JSON.stringify(record))}; Path=/`;
    expect(readCookieConsent()).toEqual({ functional: true });
    expect(hasCookieConsent("functional")).toBe(true);
  });

  it("withdrawal removes optional recovery and theme records without deleting unrelated or essential data", () => {
    writeCookieConsent({ functional: true });
    for (const key of [
      "medias.theme",
      "medias.language",
      "medias.composer.v2.brand",
      "medias.selected-workspace.user-1",
      "medias.upload.v1.file",
      "medias.upload.create.v1.file",
    ])
      writeFunctionalStorage(key, "saved");
    window.localStorage.setItem("essential-operation", "keep");
    document.cookie = "medias-theme=dark; Path=/";
    document.cookie = "session-fixture=keep; Path=/";
    writeCookieConsent({ functional: false });
    expect(Object.keys(window.localStorage)).toEqual(["essential-operation"]);
    expect(document.cookie).not.toContain("medias-theme=");
    expect(document.cookie).toContain("session-fixture=keep");
    expect(document.cookie).toContain(`${consentCookieName}=`);
    document.cookie = "session-fixture=; Path=/; Max-Age=0";
  });

  it.each([
    ["non-JSON", "not-json"],
    ["version 2", JSON.stringify({ v: 2, functional: true, expires: Date.now() + 10000 })],
    ["expired", JSON.stringify({ v: 1, functional: true, expires: Date.now() - 1 })],
    ["missing functional flag", JSON.stringify({ v: 1, expires: Date.now() + 10000 })],
    [
      "non-boolean functional flag",
      JSON.stringify({ v: 1, functional: "yes", expires: Date.now() + 10000 }),
    ],
  ])("treats %s record as no consent", (_example, value) => {
    document.cookie = `${consentCookieName}=${encodeURIComponent(value)}; Path=/`;
    expect(readCookieConsent()).toEqual(null);
    expect(hasCookieConsent("functional")).toEqual(false);
  });

  it("observes sibling-site withdrawal on focus and clears this origin's optional data", () => {
    writeCookieConsent({ functional: true });
    writeFunctionalStorage("medias.theme", "dark");
    const changed = vi.fn();
    const stop = subscribeCookieConsent(changed);
    document.cookie = `${consentCookieName}=${encodeURIComponent(JSON.stringify({ v: 1, functional: false, expires: Date.now() + 10000 }))}; Path=/`;
    window.dispatchEvent(new Event("focus"));
    expect(changed).toHaveBeenCalledOnce();
    expect(window.localStorage.getItem("medias.theme")).toBeNull();
    stop();
  });
});
