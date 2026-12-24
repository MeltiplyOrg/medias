import { prefersReducedMotion } from "@medias/ui/effects";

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
const lineHeight = 1.35;

const hash = (x: number, y: number) => {
  let value = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
};

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

function noise(x: number, y: number) {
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

function context2d(canvas: HTMLCanvasElement, options?: CanvasRenderingContext2DSettings) {
  const context = canvas.getContext("2d", options);
  if (!context) throw new Error("2D canvas is unavailable");
  return context;
}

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

function layout(word: string, width: number, height: number, scattered: boolean) {
  const cell = Math.max(5, Math.min(10, width / 130));
  const pixels = rasterize(word, width, height);
  const glyphs: Glyph[] = [];
  for (let homeY = 0; homeY < height; homeY += cell * lineHeight) {
    for (let homeX = 0; homeX < width; homeX += cell) {
      let cover = 0;
      for (const dx of [0.25, 0.75]) {
        for (const dy of [0.25, 0.75]) {
          const column = Math.floor(homeX + dx * cell);
          const row = Math.floor(homeY + dy * cell * lineHeight);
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

function trackPointer(canvas: HTMLCanvasElement) {
  const target = { x: 0, y: 0, force: 0 };
  const eased = { x: 0, y: 0, force: 0 };
  const area = canvas.parentElement ?? canvas;
  area.addEventListener("pointermove", ({ clientX, clientY }) => {
    const box = canvas.getBoundingClientRect();
    Object.assign(target, { x: clientX - box.left, y: clientY - box.top, force: 1 });
    if (eased.force < 0.05) Object.assign(eased, { x: target.x, y: target.y });
  });
  area.addEventListener("pointerleave", () => (target.force = 0));
  return () => {
    eased.x += (target.x - eased.x) * 0.18;
    eased.y += (target.y - eased.y) * 0.18;
    eased.force += (target.force - eased.force) * 0.1;
    return eased;
  };
}

function push(glyph: Glyph, pointer: { x: number; y: number; force: number }) {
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

function mount(canvas: HTMLCanvasElement) {
  const context = context2d(canvas);
  const word = canvas.dataset["wordmark"] ?? "";
  const still = prefersReducedMotion();
  const pointer = trackPointer(canvas);
  let width = 0;
  let height = 0;
  let color = "";
  let accent = "";
  let field: ReturnType<typeof layout> = { cell: 0, glyphs: [] };
  let assembled = still;
  let request = 0;
  let painted = 0;

  const draw = (time: number) => {
    const seconds = still ? 0 : time / 1000;
    const near = pointer();
    context.clearRect(0, 0, width, height);
    context.font = `${field.cell * 1.5}px "Geist Mono Variable", "Geist Mono", monospace`;
    context.textBaseline = "top";
    const sweep = ((seconds * 0.22) % 1.6) - 0.3;
    for (const glyph of field.glyphs) {
      if (seconds > 0) {
        push(glyph, near);
        assembled = true;
      }
      const along = glyph.homeX / width + glyph.homeY / height / 6;
      const lit = !still && Math.abs(along - sweep) < 0.06;
      const moved = Math.hypot(glyph.x - glyph.homeX, glyph.y - glyph.homeY) > 3;
      context.fillStyle = lit || moved ? accent : color;
      context.fillText(character(glyph, seconds), glyph.x, glyph.y);
    }
  };
  const loop = (time: number) => {
    request = requestAnimationFrame(loop);
    if (time - painted < 12) return;
    painted = time;
    draw(time);
  };
  const resize = () => {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    ({ clientWidth: width, clientHeight: height } = canvas);
    ({ color, accentColor: accent } = getComputedStyle(canvas));
    const ratio = Math.min(window.devicePixelRatio, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    field = layout(word, width, height, !assembled);
    draw(0);
  };

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(request);
    if (entry?.isIntersecting && !still) request = requestAnimationFrame(loop);
  }).observe(canvas);
  void document.fonts.ready.then(resize);
}

document.querySelectorAll<HTMLCanvasElement>("canvas[data-wordmark]").forEach(mount);
