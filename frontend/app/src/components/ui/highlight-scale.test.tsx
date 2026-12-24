// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { afterEach, describe, expect, it } from "vite-plus/test";

const SCALE = 0.9;

const originals = ["offsetWidth", "offsetHeight", "getBoundingClientRect"].map(
  (key) => [key, Object.getOwnPropertyDescriptor(HTMLElement.prototype, key)] as const,
);

afterEach(() => {
  cleanup();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, key, descriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, key);
  }
});

function box(left: number, width: number): DOMRect {
  return DOMRect.fromRect({ x: left * SCALE, y: 0, width: width * SCALE, height: 28 * SCALE });
}

function layOutScaled(): void {
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 200 });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: 28 });
  Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: Element) {
      return this.getAttribute("role") === "radiogroup" ? box(0, 200) : box(50, 60);
    },
  });
}

describe("selection pill inside a surface that is still scaling in", () => {
  it("takes the selected item's layout size, not its scaled one", async () => {
    layOutScaled();

    const view = render(
      <SegmentedControl options={["a", "b"]} value="b" onChange={() => {}} label="Range" />,
    );

    const pill = view.container.querySelector<HTMLElement>('[role="radiogroup"] > [aria-hidden]');
    await waitFor(() => expect(Number.parseFloat(pill?.style.width ?? "0")).toBeCloseTo(60));
  });
});
