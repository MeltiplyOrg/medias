// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  consentCookieName,
  readCookieConsent,
  writeFunctionalStorage,
} from "@medias/ui/cookie-consent";

import { CookiePreferencesSettings } from "./cookie-preferences-settings";

beforeEach(() => {
  document.cookie = `${consentCookieName}=; Path=/; Max-Age=0`;
  document.cookie = "medias-theme=; Path=/; Max-Age=0";
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  document.cookie = `${consentCookieName}=; Path=/; Max-Age=0`;
  document.cookie = "medias-theme=; Path=/; Max-Age=0";
  window.localStorage.clear();
});

describe("cookie preferences settings", () => {
  it("shows the current choice and applies grant and withdrawal without clearing site data manually", () => {
    const first = render(<CookiePreferencesSettings />);

    expect(screen.getByRole("heading", { name: "Cookie preferences" })).toBeInTheDocument();
    expect(screen.getByText("Not chosen yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Allow functional" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject optional" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Allow functional" }));
    expect(readCookieConsent()).toEqual({ functional: true });
    expect(screen.getByText("Allowed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Allow functional" })).not.toBeInTheDocument();

    writeFunctionalStorage("medias.theme", "dark");
    writeFunctionalStorage("medias.language", "de");
    writeFunctionalStorage("medias.composer.v2.brand", "draft");
    writeFunctionalStorage("medias.upload.v1.post", "upload-state");
    document.cookie = "medias-theme=dark; Path=/";

    fireEvent.click(screen.getByRole("button", { name: "Reject optional" }));
    expect(readCookieConsent()).toEqual({ functional: false });
    expect(screen.getByText("Rejected")).toBeInTheDocument();
    expect(window.localStorage.getItem("medias.theme")).toBeNull();
    expect(window.localStorage.getItem("medias.language")).toBeNull();
    expect(window.localStorage.getItem("medias.composer.v2.brand")).toBeNull();
    expect(window.localStorage.getItem("medias.upload.v1.post")).toBeNull();
    expect(document.cookie).not.toContain("medias-theme=dark");

    first.unmount();
    const reopened = render(<CookiePreferencesSettings />);
    expect(screen.getByText("Rejected")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Allow functional" }));
    expect(readCookieConsent()).toEqual({ functional: true });
    reopened.unmount();

    render(<CookiePreferencesSettings />);
    expect(screen.getByText("Allowed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject optional" })).toBeInTheDocument();
  });
});
