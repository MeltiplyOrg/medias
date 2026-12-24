import { context2d } from "./canvas";
import { bayer, disturbance, flow } from "./math";
import type { Painter, Size } from "./stage";

const pixel = 4;

function resolveColor(css: string): number {
  const probe = context2d(document.createElement("canvas"), { willReadFrequently: true });
  probe.fillStyle = css;
  probe.fillRect(0, 0, 1, 1);
  return new Uint32Array(probe.getImageData(0, 0, 1, 1).data.buffer)[0] ?? 0;
}

export function dither(canvas: HTMLCanvasElement): Painter {
  const context = context2d(canvas);
  let image: ImageData;
  let cells: Uint32Array;
  let ink = 0;
  let glow = 0;
  return {
    resize: ({ width, height, color, accent }) => {
      canvas.width = Math.ceil(width / pixel);
      canvas.height = Math.ceil(height / pixel);
      image = context.createImageData(canvas.width, canvas.height);
      cells = new Uint32Array(image.data.buffer);
      ink = resolveColor(color);
      glow = resolveColor(accent);
    },
    draw: (frame) => {
      for (let row = 0; row < image.height; row++) {
        for (let column = 0; column < image.width; column++) {
          const near = disturbance(column * pixel, row * pixel, frame);
          const cloud = flow(column * 0.022, row * 0.03, frame.seconds);
          const level = (cloud - 0.45) * 2.3 + near * 0.42;
          cells[row * image.width + column] =
            level > bayer(column, row) ? (near > 0.1 ? glow : ink) : 0;
        }
      }
      context.putImageData(image, 0, 0);
    },
  };
}

function surface(canvas: HTMLCanvasElement) {
  const context = context2d(canvas);
  let size: Size;
  return {
    context,
    get size() {
      return size;
    },
    resize: (next: Size) => {
      size = next;
      canvas.width = next.width * next.ratio;
      canvas.height = next.height * next.ratio;
      context.setTransform(next.ratio, 0, 0, next.ratio, 0, 0);
    },
  };
}

export function halftone(canvas: HTMLCanvasElement): Painter {
  const spacing = 14;
  const paper = surface(canvas);
  return {
    resize: paper.resize,
    draw: (frame) => {
      const { context, size } = paper;
      context.clearRect(0, 0, size.width, size.height);
      for (let y = spacing / 2; y < size.height; y += spacing) {
        for (let x = spacing / 2; x < size.width; x += spacing) {
          const near = disturbance(x, y, frame);
          const swell = flow(x * 0.006, y * 0.009, frame.seconds * 1.6);
          const radius = 4.4 * Math.min(1, Math.max(0, (swell - 0.3) * 1.9) + near * 0.85);
          if (radius < 0.35) continue;
          context.fillStyle = near > 0.14 ? size.accent : size.color;
          context.beginPath();
          context.arc(x, y, radius, 0, Math.PI * 2);
          context.fill();
        }
      }
    },
  };
}

export function ascii(canvas: HTMLCanvasElement): Painter {
  const ramp = " ··::-=+*o#%@";
  const cell = { width: 11, height: 16 };
  const paper = surface(canvas);
  return {
    resize: paper.resize,
    draw: (frame) => {
      const { context, size } = paper;
      context.clearRect(0, 0, size.width, size.height);
      context.font = `12px "Geist Mono Variable", "Geist Mono", monospace`;
      context.textBaseline = "top";
      for (let row = 0; row * cell.height < size.height; row++) {
        for (let column = 0; column * cell.width < size.width; column++) {
          const x = column * cell.width;
          const y = row * cell.height;
          const near = disturbance(x, y, frame);
          const wave = Math.sin(column * 0.16 + row * 0.33 - frame.seconds * 1.1) * 0.09;
          const level = (flow(column * 0.06, row * 0.11, frame.seconds) - 0.36) * 2 + wave + near;
          const glyph =
            ramp[Math.min(ramp.length - 1, Math.max(0, Math.floor(level * ramp.length)))];
          if (glyph === " " || !glyph) continue;
          context.fillStyle = near > 0.14 ? size.accent : size.color;
          context.fillText(glyph, x, y);
        }
      }
    },
  };
}
