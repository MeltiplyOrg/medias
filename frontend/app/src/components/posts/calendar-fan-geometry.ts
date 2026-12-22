export const FAN_PAGE_SIZE = 6;

const SLOT_ANGLES: Readonly<Record<number, readonly number[]>> = {
  1: [-90],
  2: [180, 0],
  3: [-90, 30, 150],
  4: [-135, -45, 45, 135],
  5: [-90, -18, 54, 126, 198],
  6: [-120, -60, 0, 60, 120, 180],
};

export interface FanLayout {
  compact: boolean;
  radiusX: number;
  radiusY: number;
}

export function fanLayout(width: number, height: number): FanLayout {
  if (width >= 640 && height >= 660) return { compact: false, radiusX: 230, radiusY: 212 };
  return {
    compact: true,
    radiusX: Math.min(168, (width - 112) / 2 - 10),
    radiusY: Math.max(148, Math.min(188, (height - 144) / 2 - 8)),
  };
}

export function fanSlots(total: number, { radiusX, radiusY }: FanLayout) {
  const angles = SLOT_ANGLES[Math.min(total, FAN_PAGE_SIZE)] ?? [];
  return angles.map((angle) => {
    const radians = (angle * Math.PI) / 180;
    const x = Math.round(Math.cos(radians) * radiusX);
    const rise = Math.max(-1, Math.min(1, Math.sin(radians) / Math.sin(Math.PI / 3)));
    const y = Math.round(rise * radiusY);
    const tilt = radiusX ? (x / radiusX) * (y <= 0 ? 6 : -6) : 0;
    return { x, y, rotate: Math.round(tilt * 10) / 10 };
  });
}
