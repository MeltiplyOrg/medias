// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { MorphingText } from "@meltiply/ui/morphing-text";

import { installMatchMedia, installPendingWebAnimations } from "../test/ui-sdk-setup";

async function flushMorph() {
  await act(async () => {});
}

afterEach(() => {
  cleanup();
});

describe("MorphingText", () => {
  it("formats numeric values in the caller locale and morphs their digits", async () => {
    const restoreMedia = installMatchMedia(false);
    const animations = installPendingWebAnimations();
    try {
      const { container, rerender } = render(<MorphingText value={1234} locale="fr-FR" />);
      await flushMorph();
      const root = container.firstElementChild;
      expect(root?.querySelector("[torph-text]")?.textContent).toBe((1234).toLocaleString("fr-FR"));
      expect(root?.querySelector("[torph-sr]")?.textContent).toBe((1234).toLocaleString("fr-FR"));

      rerender(<MorphingText value={1254} locale="fr-FR" />);
      await flushMorph();

      expect(root?.querySelector("[torph-sr]")?.textContent).toBe((1254).toLocaleString("fr-FR"));
      expect(root?.querySelectorAll('[torph-kind="digit"]').length).toBeGreaterThan(0);
    } finally {
      animations.restore();
      restoreMedia();
    }
  });

  it("opts non-numeric labels out of digit segmentation", async () => {
    const restoreMedia = installMatchMedia(false);
    const animations = installPendingWebAnimations();
    try {
      const { container, rerender } = render(
        <MorphingText value="Saved 1 item" locale="en" morphDigits={false} />,
      );
      await flushMorph();
      const root = container.firstElementChild;

      rerender(<MorphingText value="Saved 2 items" locale="en" morphDigits={false} />);
      await flushMorph();

      expect(root?.querySelectorAll("[torph-item]").length).toBeGreaterThan(0);
      expect(root?.querySelector('[torph-kind="digit"]')).toBeNull();
    } finally {
      animations.restore();
      restoreMedia();
    }
  });

  it("collapses updates to instant text under reduced motion", async () => {
    const restoreMedia = installMatchMedia(true);
    const animations = installPendingWebAnimations();
    try {
      const { container, rerender } = render(<MorphingText value="Saving…" locale="en" />);
      await flushMorph();
      const root = container.firstElementChild;

      rerender(<MorphingText value="Saved" locale="en" />);
      await flushMorph();

      expect(root).toHaveTextContent("Saved");
      expect(root?.querySelector("[torph-item]")).toBeNull();
      expect(root?.querySelector("[torph-sr]")).toBeNull();
      expect(animations.calls()).toBe(0);
    } finally {
      animations.restore();
      restoreMedia();
    }
  });

  it("keeps an exact assistive value separate from a compact visual value", async () => {
    const restoreMedia = installMatchMedia(false);
    const animations = installPendingWebAnimations();
    try {
      const { container } = render(
        <MorphingText value="10.5M" locale="en" morphDigits={false} accessibleValue="10,458,000" />,
      );
      await flushMorph();

      const visual = container.querySelector(":scope > span[aria-hidden='true']");
      expect(visual).toBeInTheDocument();
      expect(visual).toHaveTextContent("10.5M");
      const exact = container.querySelector(":scope > .sr-only");
      expect(exact).toHaveTextContent("10,458,000");
    } finally {
      animations.restore();
      restoreMedia();
    }
  });
});
