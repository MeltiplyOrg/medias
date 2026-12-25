// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { CookieNotice } from "@medias/ui/cookie-notice";
import {
  consentCookieName,
  readCookieConsent,
  writeCookieConsent,
} from "@medias/ui/cookie-consent";

import { LocalizedCookieNotice } from "@/components/layout/localized-cookie-notice";
import { I18nProvider, loadLanguage, useI18n } from "./i18n";

beforeEach(() => {
  document.cookie = `${consentCookieName}=; Path=/; Max-Age=0`;
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-cookie-decided");
});

afterEach(() => {
  cleanup();
  document.cookie = `${consentCookieName}=; Path=/; Max-Age=0`;
  window.localStorage.clear();
});

describe("cookie notification", () => {
  it.each([{ functional: true }, { functional: false }])(
    "renders no consent controls for a saved decision: %j",
    (choice) => {
      writeCookieConsent(choice);
      render(<CookieNotice />);
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      expect(screen.queryByRole("region")).not.toBeInTheDocument();
      expect(readCookieConsent()).toEqual(choice);
    },
  );

  it("leaves consent unset until an explicit choice and remembers rejection", () => {
    const view = render(<CookieNotice />);
    expect(screen.getByRole("region")).toBeVisible();
    expect(readCookieConsent()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reject optional" }));
    expect(readCookieConsent()).toEqual({ functional: false });
    view.unmount();
    render(<CookieNotice />);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers only the implemented optional purpose and saves it only when chosen", () => {
    render(<CookieNotice />);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Analytics/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Marketing/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Manage preferences" }));
    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(1);
    expect(checkboxes[0]).not.toBeChecked();
    expect(readCookieConsent()).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /Functional preferences/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(readCookieConsent()).toEqual({ functional: true });
  });

  it("accepts only functional preferences from the initial prompt", () => {
    render(<CookieNotice />);
    fireEvent.click(screen.getByRole("button", { name: "Allow functional" }));
    expect(readCookieConsent()).toEqual({ functional: true });
  });

  it("localizes the visible notice and updates it when the interface language changes", async () => {
    function LanguageProbe() {
      const { setLanguage } = useI18n();
      return (
        <button type="button" onClick={() => setLanguage("de")}>
          Deutsch
        </button>
      );
    }

    render(
      <I18nProvider>
        <LanguageProbe />
        <LocalizedCookieNotice policyUrl="https://meltiply.com/medias/docs/cookies" />
      </I18nProvider>,
    );
    expect(screen.getByRole("button", { name: "Allow functional" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Deutsch" }));

    expect(
      await screen.findByRole("button", { name: "Funktionale Cookies erlauben" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Ihre Cookie-Auswahl" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Lesen Sie unsere Cookie-Richtlinie" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Allow functional" })).not.toBeInTheDocument();
  });

  it.each([
    ["es", "Permitir funcionales"],
    ["fr", "Autoriser les cookies fonctionnels"],
  ] as const)("uses the %s catalog for notice actions", async (language, allowLabel) => {
    await loadLanguage(language);
    function LanguageProbe() {
      const { setLanguage } = useI18n();
      return (
        <button type="button" onClick={() => setLanguage(language)}>
          switch
        </button>
      );
    }
    const view = render(
      <I18nProvider>
        <LanguageProbe />
        <LocalizedCookieNotice policyUrl="https://meltiply.com/medias/docs/cookies" />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "switch" }));
    expect(await screen.findByRole("button", { name: allowLabel })).toBeInTheDocument();
    view.unmount();
  });

  it("reads like a toast, title above its description", () => {
    render(<CookieNotice />);
    const title = screen.getByText("Your cookie choices");
    const policy = screen.getByRole("link", { name: "Read our cookie policy" });
    expect(title.compareDocumentPosition(policy)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("uses backwards entry fill so the confirmation exit transition wins", () => {
    const cookieCss = readFileSync("../shared/cookie-notice.css", "utf8");
    expect(cookieCss).toContain("animation: cookie-enter 450ms var(--ease-spring) backwards;");
    expect(cookieCss).not.toMatch(/animation-fill-mode:\s*(?:both|forwards)\b/);
  });

  it("dismisses confirmation without returning focus to a reopen control", () => {
    vi.useFakeTimers();
    const elsewhere = document.createElement("button");
    try {
      render(<CookieNotice />);
      fireEvent.click(screen.getByRole("button", { name: "Manage preferences" }));
      expect(document.activeElement).toBe(screen.getByRole("group"));
      fireEvent.click(screen.getByRole("button", { name: "Allow functional" }));
      const status = screen.getByRole("status");
      expect(document.activeElement).toBe(status.parentElement);
      expect(readCookieConsent()).toEqual({ functional: true });
      document.body.appendChild(elsewhere);
      elsewhere.focus();
      act(() => {
        vi.advanceTimersByTime(1800);
      });
      expect(screen.getByRole("status")).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(document.activeElement).toBe(elsewhere);
      expect(screen.getAllByRole("button")).toEqual([elsewhere]);
    } finally {
      elsewhere.remove();
      vi.useRealTimers();
    }
  });
});
