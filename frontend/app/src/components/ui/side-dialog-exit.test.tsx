// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { SideDialog } from "@medias/ui/side-dialog";

const settled = Element.prototype.getAnimations;

afterEach(() => {
  cleanup();
  Element.prototype.getAnimations = settled;
});

const drawer = (
  <SideDialog open onOpenChange={() => {}} title="Post">
    Queued from Morning momentum
  </SideDialog>
);

const leaving = () => document.querySelector("[data-side-dialog][data-leaving]");

describe("side dialog removed with its page", () => {
  it("slides out as an inert copy instead of vanishing", async () => {
    const view = render(drawer);
    const running = { finished: new Promise<Animation>(() => {}) };
    Element.prototype.getAnimations = () => [running as Animation];
    view.unmount();

    await waitFor(() => expect(leaving()).not.toBeNull());
    expect(leaving()).toHaveTextContent("Queued from Morning momentum");
    expect(leaving()).toHaveAttribute("data-ending-style");
    expect(leaving()).toHaveAttribute("inert");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(leaving()).toBeNull());
  });

  it("leaves no copy behind while the drawer stays", async () => {
    render(<StrictMode>{drawer}</StrictMode>);
    await Promise.resolve();

    expect(leaving()).toBeNull();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });
});
