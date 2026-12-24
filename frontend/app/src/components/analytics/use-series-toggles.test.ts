// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { expect, it } from "vite-plus/test";
import { useSeriesToggles } from "./use-series-toggles";

const CHARTED = ["views", "likes"] as const;

it("keeps the same toggles while nothing changed, so readouts can skip a redraw", () => {
  const { result, rerender } = renderHook(() => useSeriesToggles("test-lines", CHARTED));
  const first = result.current;
  rerender();

  expect(result.current).toBe(first);
});
