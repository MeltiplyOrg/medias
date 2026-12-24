// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { useStageRoom } from "./use-stage-room";

function viewport(innerWidth: number, innerHeight: number) {
  const target = new EventTarget();
  return Object.assign(target, {
    innerWidth,
    innerHeight,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  });
}

afterEach(cleanup);

describe("useStageRoom", () => {
  it.each([
    [390, 844, false],
    [844, 390, false],
    [768, 1024, true],
    [1024, 768, true],
    [1440, 900, true],
  ])("reports room for a preview at %ix%i as %s", (width, height, expected) => {
    const view = viewport(width, height);
    expect(renderHook(() => useStageRoom(view)).result.current).toBe(expected);
  });

  it("keeps the layout while an on-screen keyboard shrinks the height", () => {
    const view = viewport(768, 1024);
    const { result } = renderHook(() => useStageRoom(view));
    const resize = (innerWidth: number, innerHeight: number) =>
      act(() => {
        Object.assign(view, { innerWidth, innerHeight });
        view.dispatchEvent(new Event("resize"));
      });
    resize(768, 620);
    expect(result.current).toBe(true);
    resize(390, 844);
    expect(result.current).toBe(false);
  });
});
