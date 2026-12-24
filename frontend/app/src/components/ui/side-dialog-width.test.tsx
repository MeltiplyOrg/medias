// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { SideDialog } from "@medias/ui/side-dialog";

afterEach(cleanup);

const drawer = (open: boolean) => (
  <SideDialog open={open} onOpenChange={() => {}} title="Post">
    body
  </SideDialog>
);

const published = () => document.documentElement.style.getPropertyValue("--side-dialog-width");

describe("side dialog width", () => {
  it("tells the page how wide it is only while it is open", () => {
    const view = render(drawer(false));
    expect(published()).toBe("");
    view.rerender(drawer(true));
    expect(published()).toMatch(/px$/);
    view.rerender(drawer(false));
    expect(published()).toBe("");
  });
});
