import { describe, expect, it } from "vite-plus/test";

import { paletteColumnStep, resolvePaletteLayout } from "./brand-profile-palette-layout";

describe("resolvePaletteLayout", () => {
  it.each([
    ["the narrowest honeycomb", 428, 16, "honeycomb"],
    ["one pixel short of honeycomb", 427, 16, "grid-6"],
    ["the narrowest grid-6", 284, 16, "grid-6"],
    ["one pixel short of grid-6", 283, 16, "grid-5"],
    ["the narrowest grid-5", 236, 16, "grid-5"],
    ["one pixel short of grid-5", 235, 16, "grid-4"],
    ["the narrowest grid-4", 188, 16, "grid-4"],
    ["one pixel short of grid-4", 187, 16, "grid-3"],
    ["the narrowest grid-3", 140, 16, "grid-3"],
    ["one pixel short of grid-3", 139, 16, "grid-2"],
    ["the narrowest grid-2", 92, 16, "grid-2"],
    ["one pixel short of grid-2", 91, 16, "grid-1"],
    ["the narrowest grid-1", 44, 16, "grid-1"],
    ["no width", 0, 16, "grid-1"],
    ["428 pixels at a 16 pixel root", 428, 16, "honeycomb"],
    ["428 pixels at a 20 pixel root", 428, 20, "grid-6"],
    ["236 pixels at a 20 pixel root", 236, 20, "grid-4"],
    ["a root size of zero", 27, 0, "honeycomb"],
  ])("%s", (_example, contentWidth, remSize, layout) => {
    expect(resolvePaletteLayout(contentWidth, remSize)).toEqual(layout);
  });

  it("a default root size", () => {
    expect(resolvePaletteLayout(236)).toEqual("grid-5");
  });
});

describe("paletteColumnStep", () => {
  it.each([
    ["honeycomb", 8],
    ["grid-6", 6],
    ["grid-5", 5],
    ["grid-4", 4],
    ["grid-3", 3],
    ["grid-2", 2],
    ["grid-1", 1],
  ] as const)("the %s layout", (layout, step) => {
    expect(paletteColumnStep(layout)).toEqual(step);
  });
});
