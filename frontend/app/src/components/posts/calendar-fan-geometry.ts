const MARGIN = 16;
const CELL_GAP = 8;
const HUB_HALF_WIDTH = 72;
const HUB_HALF_HEIGHT = 56;

export interface FanOrigin {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FanViewport {
  width: number;
  height: number;
}

interface Point {
  x: number;
  y: number;
}

interface FanSlot extends Point {
  rotate: number;
}

export interface FanPlan {
  cardWidth: number;
  cardHeight: number;
  perRow: number;
  hub: Point;
  slots: FanSlot[];
}

const DESKTOP = { perRow: 6, gap: 12, minHeight: 150, maxWidth: 150, maxHeight: 196 };
const COMPACT = { perRow: 3, gap: 8, minHeight: 112, maxWidth: 112, maxHeight: 144 };
const MIN_CARD_WIDTH = 112;
const DIP = 4;

function fanSizing({ width, height }: FanViewport) {
  return width < 640 || height < 560 ? COMPACT : DESKTOP;
}

export function fanPageSize(viewport: FanViewport): number {
  return fanSizing(viewport).perRow * 2;
}

function within(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

interface Row {
  top: number;
  lean: -1 | 0 | 1;
}

interface RowLayout {
  cardHeight: number;
  rows: Row[];
}

function fanRows(
  origin: FanOrigin,
  height: number,
  count: number,
  sizing: typeof DESKTOP,
): RowLayout {
  const { gap, minHeight, maxHeight } = sizing;
  const cellTop = origin.y - origin.height / 2 - CELL_GAP;
  const cellBottom = origin.y + origin.height / 2 + CELL_GAP;
  const above = cellTop - MARGIN;
  const below = height - MARGIN - cellBottom;
  const opensUp = above >= maxHeight || (below < maxHeight && above > below);
  const room = opensUp ? above : below;
  const clampTop = (top: number, block: number) => within(top, MARGIN, height - MARGIN - block);

  if (count <= sizing.perRow) {
    const cardHeight = within(room, minHeight, maxHeight);
    const top = clampTop(opensUp ? cellTop - cardHeight : cellBottom, cardHeight);
    return { cardHeight, rows: [{ top, lean: opensUp ? 1 : -1 }] };
  }
  if (above >= minHeight && below >= minHeight) {
    const cardHeight = Math.min(maxHeight, above, below);
    return {
      cardHeight,
      rows: [
        { top: cellTop - cardHeight, lean: 1 },
        { top: cellBottom, lean: -1 },
      ],
    };
  }
  const cardHeight = within((room - gap) / 2, minHeight, maxHeight);
  const block = 2 * cardHeight + gap;
  const top = clampTop(opensUp ? cellTop - block : cellBottom, block);
  return {
    cardHeight,
    rows: [
      { top, lean: 0 },
      { top: top + cardHeight + gap, lean: 0 },
    ],
  };
}

export function fanPlan(origin: FanOrigin, viewport: FanViewport, count: number): FanPlan {
  const sizing = fanSizing(viewport);
  const { cardHeight, rows } = fanRows(origin, viewport.height, count, sizing);
  const perRow = Math.ceil(count / rows.length);
  const free = viewport.width - 2 * MARGIN;
  const cardWidth = within(
    Math.floor((free - (perRow - 1) * sizing.gap) / perRow),
    MIN_CARD_WIDTH,
    sizing.maxWidth,
  );
  const step = perRow > 1 ? Math.min(cardWidth + sizing.gap, (free - cardWidth) / (perRow - 1)) : 0;
  const span = (perRow - 1) * step + cardWidth;
  const centre = within(origin.x, MARGIN + span / 2, viewport.width - MARGIN - span / 2);
  const hub = {
    x: within(origin.x, HUB_HALF_WIDTH, viewport.width - HUB_HALF_WIDTH),
    y: within(origin.y, HUB_HALF_HEIGHT, viewport.height - HUB_HALF_HEIGHT),
  };
  const slots = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / perRow);
    const inRow = Math.min(perRow, count - row * perRow);
    const offset = (index % perRow) - (inRow - 1) / 2;
    const { top, lean } = rows[row];
    const x = Math.round(centre + offset * step);
    const overHub = Math.abs(x - hub.x) < cardWidth / 2 + HUB_HALF_WIDTH;
    return {
      x,
      y: Math.round(top + cardHeight / 2 + (overHub ? 0 : lean * DIP * offset ** 2)),
      rotate: lean * offset * 3,
    };
  });
  return {
    cardWidth,
    cardHeight: Math.round(cardHeight),
    perRow,
    hub,
    slots,
  };
}
