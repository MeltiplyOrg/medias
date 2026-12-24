// @vitest-environment jsdom
import * as React from "react";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { CenterDialog, CenterDialogContent, CenterDialogTitle } from "@medias/ui/center-dialog";

function ProfileFlow(): React.ReactElement {
  const [confirm, setConfirm] = React.useState(false);
  return (
    <CenterDialog open>
      <CenterDialogContent aria-describedby={undefined}>
        <CenterDialogTitle>Edit profile</CenterDialogTitle>
        <label>
          Profile name
          <input defaultValue="Original" />
        </label>
        <button type="button" onClick={() => setConfirm(true)}>
          Delete profile
        </button>
        <CenterDialog open={confirm} onOpenChange={setConfirm}>
          <CenterDialogContent aria-describedby={undefined}>
            <CenterDialogTitle>Delete profile?</CenterDialogTitle>
            <button type="button" onClick={() => setConfirm(false)}>
              Keep profile
            </button>
          </CenterDialogContent>
        </CenterDialog>
      </CenterDialogContent>
    </CenterDialog>
  );
}

function measureAs(rect: (element: Element) => DOMRect) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return rect(this);
  });
}

afterEach(async () => {
  await act(async () => cleanup());
  vi.restoreAllMocks();
});

describe("centered dialog handoff accessibility", () => {
  beforeEach(() => measureAs(() => new DOMRect(200, 200, 400, 200)));

  it("keeps the edited input alive and excludes outgoing copies from accessible content", async () => {
    render(<ProfileFlow />);
    const input = screen.getByRole("textbox", { name: "Profile name" });
    fireEvent.change(input, { target: { value: "Edited profile" } });

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete profile" })));
    expect(screen.getByRole("dialog", { name: "Delete profile?" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Profile name" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "Delete profile?" })).toHaveLength(1);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Keep profile" })));
    expect(screen.queryByRole("dialog", { name: "Delete profile?" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Profile name" })).toBe(input);
    expect(input).toHaveValue("Edited profile");
    expect(screen.getAllByRole("heading", { name: "Edit profile" })).toHaveLength(1);
  });

  it("exposes a third sibling nested dialog when an earlier covered ancestor hid its branch", async () => {
    function ThreeDialogFlow() {
      const [second, setSecond] = React.useState(false);
      const [third, setThird] = React.useState(false);
      return (
        <CenterDialog open>
          <CenterDialogContent aria-describedby={undefined}>
            <CenterDialogTitle>First dialog</CenterDialogTitle>
            <div>
              <button type="button" onClick={() => setSecond(true)}>
                Open second
              </button>
              <CenterDialog open={second} onOpenChange={setSecond}>
                <CenterDialogContent aria-describedby={undefined}>
                  <CenterDialogTitle>Second dialog</CenterDialogTitle>
                  <button type="button" onClick={() => setThird(true)}>
                    Open third
                  </button>
                </CenterDialogContent>
              </CenterDialog>
            </div>
            <div>
              <CenterDialog open={third} onOpenChange={setThird}>
                <CenterDialogContent aria-describedby={undefined}>
                  <CenterDialogTitle>Third dialog</CenterDialogTitle>
                  <button type="button" onClick={() => setThird(false)}>
                    Close third
                  </button>
                </CenterDialogContent>
              </CenterDialog>
            </div>
          </CenterDialogContent>
        </CenterDialog>
      );
    }

    render(<ThreeDialogFlow />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Open second" })));
    expect(screen.getByRole("dialog", { name: "Second dialog" })).toBeInTheDocument();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Open third" })));
    expect(screen.getByRole("dialog", { name: "Third dialog" })).toBeInTheDocument();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Close third" })));
    expect(screen.queryByRole("dialog", { name: "Third dialog" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Second dialog" })).toBeInTheDocument();
  });
});

describe("phone sheet handoff", () => {
  it("morphs between sheets of different heights that share the bottom edge", async () => {
    measureAs((element) => {
      const height = element.textContent?.startsWith("Delete profile?") ? 200 : 500;
      return new DOMRect(0, window.innerHeight - height, 390, height);
    });
    render(<ProfileFlow />);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete profile" })));

    expect(screen.getByRole("dialog", { name: "Delete profile?" })).toHaveAttribute(
      "data-dialog-motion",
      "morph-in",
    );
  });
});
