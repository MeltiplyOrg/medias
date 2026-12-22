// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { IslandConfirm } from "./island-confirm";

afterEach(cleanup);

function renderConfirm(busy = false) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <IslandConfirm
      open
      busy={busy}
      title="Delete this post?"
      description="Published copies stay live."
      cancelLabel="Keep post"
      confirmLabel="Delete post"
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );
  const backdrop = () => document.querySelector<HTMLElement>("body [role='presentation']");
  return { onCancel, onConfirm, backdrop };
}

describe("IslandConfirm", () => {
  it("starts on the safe action and confirms only from the destructive one", async () => {
    const { onCancel, onConfirm } = renderConfirm();
    expect(screen.getByRole("alertdialog")).toHaveAccessibleName("Delete this post?");
    await waitFor(() => expect(screen.getByRole("button", { name: "Keep post" })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Delete post" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancels on an outside press from a backdrop outside the pill", () => {
    const { onCancel, backdrop } = renderConfirm();
    expect(screen.getByRole("alertdialog").parentElement?.contains(backdrop())).toBe(false);
    fireEvent.pointerUp(backdrop()!, { button: 0 });
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("ignores cancelling while the action runs", () => {
    const { onCancel, backdrop } = renderConfirm(true);
    fireEvent.pointerUp(backdrop()!, { button: 0 });
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });
});
