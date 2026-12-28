// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { Plus } from "lucide-react";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { I18nProvider } from "@/lib/i18n";
import { installElementRect } from "@/test/ui-sdk-setup";
import { IslandAction, PageIsland } from "./page-island";
import { WorkspaceIsland } from "./workspace-island";

let restoreRect: () => void;

beforeEach(() => {
  restoreRect = installElementRect(new DOMRect(100, 100, 80, 28));
});

afterEach(() => {
  cleanup();
  restoreRect();
});

function leaningControls() {
  fireEvent.pointerMove(window, { clientX: 200, clientY: 140, pointerType: "mouse" });
  return document.querySelectorAll('[data-energy]:not([data-energy="0"])').length;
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

describe("the default action beside page arrows", () => {
  const slot = () => undefined;

  it.each([
    ["leans while it is alone", false, 1],
    ["holds still while the arrows share the island", true, 0],
  ])("%s", (_name, paging, leaning) => {
    render(
      <I18nProvider>
        <WorkspaceIsland
          onCreatePost={slot}
          canWriteContent
          mode={paging ? "pager" : null}
          paging={paging}
          placement={{ size: "large", shift: { x: 0, y: 0 } }}
          confirmSlotRef={slot}
          selectionSlotRef={slot}
          previewSlotRef={slot}
          pageSlotRef={slot}
          beforeSlotRef={slot}
          afterSlotRef={slot}
          inert={false}
        />
      </I18nProvider>,
    );
    expect(leaningControls()).toBe(leaning);
  });
});
