import { prefersReducedMotion } from "@medias/ui/effects";

import { context2d } from "./canvas";
import { noise } from "./math";
import type { Frame, Painter, Size } from "./stage";

interface Glyph {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  speedX: number;
  speedY: number;
  cover: number;
  seed: number;
}

const dense = "@#%&8MW";
const edge = "=+:-*";
const reach = 110;

function rasterize(word: string, width: number, height: number) {
  const context = context2d(document.createElement("canvas"), { willReadFrequently: true });
  context.canvas.width = width;
  context.canvas.height = height;
  const font = (size: number) => `600 ${size}px "Geist Variable", Geist, sans-serif`;
  context.font = font(100);
  const measured = context.measureText(word);
  const tall = measured.actualBoundingBoxAscent + measured.actualBoundingBoxDescent;
  const size = 100 * Math.min((width * 0.96) / measured.width, (height * 0.96) / tall);
  context.font = font(size);
  context.textAlign = "center";
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = context.measureText(word);
  context.fillText(word, width / 2, (height + up - down) / 2);
  return context.getImageData(0, 0, width, height).data;
}

function layout({ width, height }: Size, word: string, scattered: boolean) {
  const cell = Math.max(5, Math.min(10, width / 130));
  const pixels = rasterize(word, width, height);
  const glyphs: Glyph[] = [];
  for (let homeY = 0; homeY < height; homeY += cell * 1.35) {
    for (let homeX = 0; homeX < width; homeX += cell) {
      let cover = 0;
      for (const dx of [0.25, 0.75]) {
        for (const dy of [0.25, 0.75]) {
          const column = Math.floor(homeX + dx * cell);
          const row = Math.floor(homeY + dy * cell * 1.35);
          cover += (pixels[(row * width + column) * 4 + 3] ?? 0) / 1020;
        }
      }
      if (cover < 0.2) continue;
      glyphs.push({
        homeX,
        homeY,
        x: scattered ? Math.random() * width : homeX,
        y: scattered ? height + Math.random() * height : homeY,
        speedX: 0,
        speedY: 0,
        cover,
        seed: Math.random(),
      });
    }
  }
  return { cell, glyphs };
}

function push(glyph: Glyph, { pointer }: Frame) {
  const awayX = glyph.x - pointer.x;
  const awayY = glyph.y - pointer.y;
  const distance = Math.hypot(awayX, awayY) || 1;
  const force = Math.max(0, 1 - distance / reach) * pointer.force * 7;
  glyph.speedX =
    (glyph.speedX + (glyph.homeX - glyph.x) * 0.055 + (awayX / distance) * force) * 0.8;
  glyph.speedY =
    (glyph.speedY + (glyph.homeY - glyph.y) * 0.055 + (awayY / distance) * force) * 0.8;
  glyph.x += glyph.speedX;
  glyph.y += glyph.speedY;
}

function character({ cover, seed, homeX, homeY }: Glyph, seconds: number) {
  const set = cover > 0.72 ? dense : edge;
  const drift = noise(homeX * 0.02 - seconds * 0.9, homeY * 0.02 + seed);
  return set.charAt(Math.floor((seed + drift) * set.length) % set.length);
}

export function wordmark(canvas: HTMLCanvasElement): Painter {
  const context = context2d(canvas);
  const word = canvas.dataset["word"] ?? "";
  const still = prefersReducedMotion();
  let size: Size;
  let field: ReturnType<typeof layout>;
  let assembled = still;
  return {
    resize: (next) => {
      size = next;
      canvas.width = next.width * next.ratio;
      canvas.height = next.height * next.ratio;
      context.setTransform(next.ratio, 0, 0, next.ratio, 0, 0);
      field = layout(next, word, !assembled);
    },
    draw: (frame) => {
      context.clearRect(0, 0, size.width, size.height);
      context.font = `${field.cell * 1.5}px "Geist Mono Variable", "Geist Mono", monospace`;
      context.textBaseline = "top";
      const sweep = ((frame.seconds * 0.22) % 1.6) - 0.3;
      for (const glyph of field.glyphs) {
        if (frame.seconds > 0) {
          push(glyph, frame);
          assembled = true;
        }
        const along = glyph.homeX / size.width + glyph.homeY / size.height / 6;
        const lit = !still && Math.abs(along - sweep) < 0.06;
        const moved = Math.hypot(glyph.x - glyph.homeX, glyph.y - glyph.homeY) > 3;
        context.fillStyle = lit || moved ? size.accent : size.color;
        context.fillText(character(glyph, frame.seconds), glyph.x, glyph.y);
      }
    },
  };
}
