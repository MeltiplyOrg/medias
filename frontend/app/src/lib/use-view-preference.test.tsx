// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { writeCookieConsent } from "@medias/ui/cookie-consent";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { useChoicePreference, useSetPreference } from "./use-view-preference";

const SIZES = [2, 3, 4] as const;

afterEach(() => {
  cleanup();
  writeCookieConsent({ functional: false });
  localStorage.clear();
});

describe("view preferences", () => {
  it("comes back after a remount and ignores a value that is no longer offered", () => {
    writeCookieConsent({ functional: true });
    const first = renderHook(() => useChoicePreference<number>("size", SIZES, 4));
    act(() => first.result.current[1](2));
    first.unmount();

    expect(renderHook(() => useChoicePreference<number>("size", SIZES, 4)).result.current[0]).toBe(
      2,
    );

    localStorage.setItem("medias.view.size", "9");
    expect(renderHook(() => useChoicePreference<number>("size", SIZES, 4)).result.current[0]).toBe(
      4,
    );
  });

  it("remembers a set and forgets everything when consent is withdrawn", () => {
    writeCookieConsent({ functional: true });
    const first = renderHook(() => useSetPreference("lines"));
    act(() => first.result.current[1]("views"));
    act(() => first.result.current[1]("likes"));
    first.unmount();

    const again = renderHook(() => useSetPreference("lines"));
    expect([...again.result.current[0]]).toEqual(["views", "likes"]);

    act(() => writeCookieConsent({ functional: false }));
    expect(localStorage.getItem("medias.view.lines")).toBeNull();
  });
});
