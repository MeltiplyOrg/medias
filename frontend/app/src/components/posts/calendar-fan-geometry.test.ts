import { describe, expect, it } from "vite-plus/test";
import { fanPageSize, fanPlan, type FanOrigin, type FanViewport } from "./calendar-fan-geometry";

const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

function cell(x: number, y: number): FanOrigin {
  return { x, y, width: 190, height: 140 };
}

function cardBounds(origin: FanOrigin, viewport: FanViewport, total: number) {
  const plan = fanPlan(origin, viewport, Math.min(total, fanPageSize(viewport)));
  const halfHeight = plan.cardHeight / 2;
  return plan.slots.map((slot) => ({
    left: slot.x - plan.cardWidth / 2,
    right: slot.x + plan.cardWidth / 2,
    top: slot.y - halfHeight,
    bottom: slot.y + halfHeight,
  }));
}

describe("calendar fan plan", () => {
  it("keeps the close control on the cell that was opened", () => {
    expect(fanPlan(cell(300, 420), desktop, 6).hub).toEqual({ x: 300, y: 420 });
    expect(fanPlan(cell(1330, 760), desktop, 2).hub).toEqual({ x: 1330, y: 760 });
  });

  it("opens above a low cell and below a high one", () => {
    expect(fanPlan(cell(700, 700), desktop, 3).slots.every((slot) => slot.y < 700)).toBe(true);
    expect(fanPlan(cell(700, 190), desktop, 3).slots.every((slot) => slot.y > 190)).toBe(true);
  });

  it("puts six above the cell and six below it on a desktop screen", () => {
    expect(fanPageSize(desktop)).toBe(12);
    const ys = fanPlan(cell(700, 450), desktop, 12).slots.map((slot) => slot.y);
    expect(ys.slice(0, 6).every((y) => y < 450)).toBe(true);
    expect(ys.slice(6).every((y) => y > 450)).toBe(true);
  });

  it("shows six at a time on a phone", () => {
    expect(fanPageSize(phone)).toBe(6);
  });

  it("stays beside the cell instead of gathering in the middle", () => {
    const xs = fanPlan(cell(1300, 500), desktop, 3).slots.map((slot) => slot.x);
    expect(Math.min(...xs)).toBeGreaterThan(desktop.width / 2);
  });

  it("never lays a card over the close control", () => {
    for (const [x, y] of [
      [280, 260],
      [700, 450],
      [1340, 820],
      [1340, 260],
      [280, 820],
    ]) {
      const { hub } = fanPlan(cell(x, y), desktop, 12);
      for (const card of cardBounds(cell(x, y), desktop, 12)) {
        const apart =
          card.right <= hub.x - 72 ||
          card.left >= hub.x + 72 ||
          card.bottom <= hub.y - 52 ||
          card.top >= hub.y + 52;
        expect(apart).toBe(true);
      }
    }
  });

  it.each([
    [desktop, cell(280, 190)],
    [desktop, cell(1340, 830)],
    [phone, cell(40, 220)],
    [phone, cell(350, 700)],
    [{ width: 800, height: 700 }, cell(400, 350)],
  ])("keeps every card on screen at %o", (viewport, origin) => {
    for (const card of cardBounds(origin, viewport, 25)) {
      expect(card.left).toBeGreaterThanOrEqual(0);
      expect(card.right).toBeLessThanOrEqual(viewport.width);
      expect(card.top).toBeGreaterThanOrEqual(0);
      expect(card.bottom).toBeLessThanOrEqual(viewport.height);
    }
  });
});
