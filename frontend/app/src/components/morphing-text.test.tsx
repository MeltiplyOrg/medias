// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { MorphingText } from "@meltiply/ui/morphing-text";

function installMatchMedia(matches: boolean) {
  const original = window.matchMedia;
  window.matchMedia = (query: string): MediaQueryList => ({
    addEventListener: () => {},
    addListener: () => {},
    dispatchEvent: () => false,
    matches,
    media: query,
    onchange: null,
    removeEventListener: () => {},
    removeListener: () => {},
  });
  return () => {
    window.matchMedia = original;
  };
}

function installWebAnimations() {
  const originalAnimate = Element.prototype.animate;
  const originalElementAnimations = Element.prototype.getAnimations;
  const originalDocumentAnimations = Document.prototype.getAnimations;
  const originalRangeRect = Range.prototype.getBoundingClientRect;
  const originalCanvasContext = HTMLCanvasElement.prototype.getContext;
  const animations = new WeakMap<Element, Set<Animation>>();
  let calls = 0;

  Element.prototype.animate = function (
    keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
    options?: number | KeyframeAnimationOptions,
  ): Animation {
    calls += 1;
    const duration = typeof options === "number" ? options : options?.duration;
    // SAFETY: jsdom has no WAAPI objects; torph only reads timing and keyframes from this stand-in.
    const effect = {
      target: this,
      composite: typeof options === "object" ? (options.composite ?? "replace") : "replace",
      getKeyframes: () =>
        Array.isArray(keyframes) ? keyframes : keyframes === null ? [] : [keyframes],
      getComputedTiming: () => ({ endTime: typeof duration === "number" ? duration : 0 }),
    } as KeyframeEffect;
    // SAFETY: jsdom has no Animation constructor; the defined properties are the surface torph reads.
    const animation = Object.create(null) as Animation;
    let playState: AnimationPlayState = "running";
    Object.defineProperties(animation, {
      cancel: {
        value: () => {
          playState = "idle";
          animations.get(this)?.delete(animation);
        },
      },
      effect: { value: effect },
      finished: { value: new Promise<Animation>(() => {}) },
      playState: { get: () => playState },
    });
    const owned = animations.get(this) ?? new Set<Animation>();
    owned.add(animation);
    animations.set(this, owned);
    return animation;
  };

  Element.prototype.getAnimations = function (options?: GetAnimationsOptions): Animation[] {
    const elements = options?.subtree ? [this, ...this.querySelectorAll("*")] : [this];
    return elements.flatMap((element) => Array.from(animations.get(element) ?? []));
  };

  // SAFETY: jsdom only needs canvas measurement to be unavailable; it has no canvas backend.
  HTMLCanvasElement.prototype.getContext = (() =>
    null) as typeof HTMLCanvasElement.prototype.getContext;

  Range.prototype.getBoundingClientRect = function (): DOMRect {
    return new DOMRect(0, 0, 0, 0);
  };

  Document.prototype.getAnimations = function (): Animation[] {
    return Array.from(this.querySelectorAll("*")).flatMap((element) =>
      Array.from(animations.get(element) ?? []),
    );
  };

  return {
    calls: () => calls,
    restore() {
      Element.prototype.animate = originalAnimate;
      Element.prototype.getAnimations = originalElementAnimations;
      Document.prototype.getAnimations = originalDocumentAnimations;
      Range.prototype.getBoundingClientRect = originalRangeRect;
      HTMLCanvasElement.prototype.getContext = originalCanvasContext;
    },
  };
}

async function flushMorph() {
  await act(async () => {});
}

afterEach(() => {
  cleanup();
});

describe("MorphingText", () => {
  it("formats numeric values in the caller locale and morphs their digits", async () => {
    const restoreMedia = installMatchMedia(false);
    const animations = installWebAnimations();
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
    const animations = installWebAnimations();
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
    const animations = installWebAnimations();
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
    const animations = installWebAnimations();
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
