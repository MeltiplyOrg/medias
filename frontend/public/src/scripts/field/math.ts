import type { Frame } from "./stage";

const hash = (x: number, y: number) => {
  let value = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
};

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

export function noise(x: number, y: number): number {
  const column = Math.floor(x);
  const row = Math.floor(y);
  const across = x - column;
  const down = y - row;
  const u = across * across * (3 - 2 * across);
  const v = down * down * (3 - 2 * down);
  return mix(
    mix(hash(column, row), hash(column + 1, row), u),
    mix(hash(column, row + 1), hash(column + 1, row + 1), u),
    v,
  );
}

export const flow = (x: number, y: number, seconds: number) =>
  noise(x + seconds * 0.16, y - seconds * 0.07) * 0.65 +
  noise(x * 2.3 - seconds * 0.11, y * 2.3 + seconds * 0.19) * 0.35;

const reach = 200;
const ringSpeed = 420;
const ringWidth = 46;

export function disturbance(x: number, y: number, { pointer, ripples }: Frame): number {
  if (pointer.force < 0.01 && ripples.length === 0) return 0;
  let force =
    Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / reach) ** 2 * pointer.force;
  for (const ripple of ripples) {
    const off = Math.abs(Math.hypot(x - ripple.x, y - ripple.y) - ripple.age * ringSpeed);
    if (off < ringWidth) force += (1 - off / ringWidth) * Math.max(0, 1 - ripple.age / 1.6);
  }
  return Math.min(1, force);
}

const bayerOrder = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28,
  52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7,
  39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];

export const bayer = (column: number, row: number) =>
  ((bayerOrder[(row & 7) * 8 + (column & 7)] ?? 0) + 0.5) / 64;
