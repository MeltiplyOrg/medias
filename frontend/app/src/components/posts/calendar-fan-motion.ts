export const MORPH_SPRING = { type: "spring", visualDuration: 0.38, bounce: 0.18 } as const;
export const HOME_SPRING = { type: "spring", visualDuration: 0.3, bounce: 0 } as const;
export const INSTANT = { duration: 0 } as const;
export const CROSSFADE = { duration: 0.15 } as const;

export type FanShape = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotate: number;
};
