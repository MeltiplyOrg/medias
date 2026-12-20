// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { Toaster, toast, type ToastVariant } from "@medias/ui/toast";

function showToast(...args: Parameters<typeof toast>): string {
  let id = "";
  act(() => {
    id = toast(...args);
  });
  return id;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  act(() => {
    toast.dismiss();
    vi.advanceTimersByTime(1200);
  });
  cleanup();
  vi.useRealTimers();
  document.querySelector("style[data-toast]")?.remove();
});

describe("ding toast owner", () => {
  it.each([
    ["success", "success"],
    ["error", "error"],
    ["warning", "warning"],
    ["info", "info"],
    ["loading", "loading"],
    ["default", "info"],
  ] as const)("renders the %s outcome through ding", (variant: ToastVariant, type: string) => {
    render(<Toaster />);
    showToast("Outcome finished", {
      description: "The outcome details are visible.",
      variant,
    });

    expect(document.querySelector(".tst")).toHaveAttribute("data-type", type);
    expect(screen.getByText("Outcome finished")).toBeInTheDocument();
    expect(screen.getByText("The outcome details are visible.")).toBeInTheDocument();
  });

  it("morphs rapid successive outcomes in place with only the latest payload", () => {
    render(<Toaster />);
    showToast("Alpha", { description: "first body" });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    showToast("Beta", { description: "stale body" });
    showToast("Gamma", { description: "third body" });

    expect(document.querySelectorAll(".tst-slot")).toHaveLength(1);
    expect(screen.getByText("Gamma")).toBeInTheDocument();
    expect(screen.getByText("third body")).toBeInTheDocument();
    expect(screen.queryByText("Beta")).not.toBeInTheDocument();
    expect(screen.queryByText("stale body")).not.toBeInTheDocument();
    expect(screen.queryByText("Alpha")).not.toBeInTheDocument();
  });

  it("morphs upload progress updates into the visible loading toast", () => {
    render(<Toaster />);
    const id = showToast("Uploading image", {
      description: "hero.png",
      variant: "loading",
      progress: 0.25,
    });
    act(() => {
      toast.update(id, { progress: 0.8 });
    });

    expect(document.querySelectorAll(".tst-slot")).toHaveLength(1);
    const progress = document.querySelector<HTMLElement>(".tst-progress");
    expect(progress?.style.getPropertyValue("--pg")).toBe("0.8");

    act(() => {
      toast.update(id, {
        title: "Image uploaded",
        variant: "success",
        progress: null,
      });
    });

    expect(document.querySelectorAll(".tst-slot")).toHaveLength(1);
    expect(document.querySelector(".tst")).toHaveAttribute("data-type", "success");
    expect(screen.getByText("Image uploaded")).toBeInTheDocument();
    expect(document.querySelector(".tst-progress")).toBeNull();
  });

  it("collapses an exact repeat into the visible toast count", () => {
    render(<Toaster />);
    showToast("Copied", { description: "Copied “alpha-value” to your clipboard." });
    showToast("Copied", { description: "Copied “alpha-value” to your clipboard." });

    expect(document.querySelectorAll(".tst-slot")).toHaveLength(1);
    expect(screen.getByText("×2")).toBeInTheDocument();
    expect(screen.getByText("Copied “alpha-value” to your clipboard.")).toBeInTheDocument();
  });

  it("runs an action and dismisses its toast", () => {
    const onClick = vi.fn();
    render(<Toaster />);
    showToast("Publish failed", {
      description: "The provider rejected the request.",
      variant: "error",
      action: {
        label: "Retry",
        onClick: () => {
          onClick();
          return Promise.resolve();
        },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".tst")).toHaveAttribute("data-phase", "closing");
  });

  it("morphs an action result in place", () => {
    render(<Toaster />);
    showToast("Publish failed", {
      description: "The provider rejected the request.",
      variant: "error",
      action: {
        label: "Retry",
        onClick: () => ({
          title: "Retrying publish",
          description: "The publish request is running.",
          variant: "loading",
        }),
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(document.querySelectorAll(".tst-slot")).toHaveLength(1);
    expect(document.querySelector(".tst")).toHaveAttribute("data-type", "loading");
    expect(screen.getByText("Retrying publish")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  it("announces errors assertively and dismisses them from the keyboard", () => {
    render(<Toaster />);
    showToast("Could not save", {
      description: "Try again in a moment.",
      variant: "error",
    });

    expect(document.querySelector(".tst-viewport [role='alert']")).toHaveTextContent(
      "Could not save. Try again in a moment.",
    );
    fireEvent.keyDown(document, { key: "Escape", bubbles: true, cancelable: true });
    expect(document.querySelector(".tst")).toHaveAttribute("data-phase", "closing");
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(screen.queryByText("Could not save")).not.toBeInTheDocument();
  });

  it("strips a single trailing period from toast titles so live announcements do not double it", () => {
    render(<Toaster />);
    const id = showToast("TikTok connected successfully.", {
      description: "The Channel is ready to publish and schedule.",
      variant: "success",
    });

    expect(document.querySelector(".tst-title")?.textContent).toBe("TikTok connected successfully");
    expect(document.querySelector(".tst-viewport [role='status']")).toHaveTextContent(
      "TikTok connected successfully. The Channel is ready to publish and schedule.",
    );

    act(() => {
      toast.update(id, { title: "Uploading..." });
    });
    expect(document.querySelector(".tst-title")?.textContent).toBe("Uploading...");
  });

  it("injects ding's reduced-motion stylesheet", () => {
    render(<Toaster />);

    expect(document.querySelector("style[data-toast]")?.textContent).toContain(
      "prefers-reduced-motion:reduce",
    );
  });
});
