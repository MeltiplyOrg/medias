// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { Plus } from "lucide-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { IslandAction, PageIsland } from "./page-island";

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(100, 100, 80, 28),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function leaningControls() {
  fireEvent.pointerMove(window, { clientX: 200, clientY: 140, pointerType: "mouse" });
  return document.querySelectorAll("[data-energy]").length;
}

describe("island actions and the pointer", () => {
  it("lets a lone action lean toward the pointer", () => {
    render(
      <PageIsland>
        <IslandAction icon={Plus} label="Create post" />
      </PageIsland>,
    );
    expect(leaningControls()).toBe(1);
    expect(document.querySelectorAll("canvas")).toHaveLength(1);
  });

  it("holds every action still when the island has more than one control", () => {
    render(
      <PageIsland>
        <IslandAction icon={Plus} label="Range" />
        <IslandAction icon={Plus} label="Live" />
      </PageIsland>,
    );
    expect(leaningControls()).toBe(0);
    expect(document.querySelectorAll("canvas")).toHaveLength(0);
  });
});
