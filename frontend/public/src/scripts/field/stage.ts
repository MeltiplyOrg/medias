import { prefersReducedMotion } from "@medias/ui/effects";

interface Ripple {
  x: number;
  y: number;
  age: number;
}

export interface Frame {
  seconds: number;
  pointer: { x: number; y: number; force: number };
  ripples: Ripple[];
}

export interface Size {
  width: number;
  height: number;
  ratio: number;
  color: string;
  accent: string;
}

export interface Painter {
  resize: (size: Size) => void;
  draw: (frame: Frame) => void;
}

const rippleLife = 1.6;

function trackPointer(area: HTMLElement, canvas: HTMLCanvasElement) {
  const target = { x: 0, y: 0, force: 0 };
  const eased = { x: 0, y: 0, force: 0 };
  let ripples: { x: number; y: number; born: number }[] = [];
  const local = ({ clientX, clientY }: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: clientX - box.left, y: clientY - box.top };
  };
  area.addEventListener("pointermove", (event) => {
    Object.assign(target, local(event), { force: 1 });
    if (eased.force < 0.05) Object.assign(eased, local(event));
  });
  area.addEventListener("pointerleave", () => (target.force = 0));
  area.addEventListener("pointerdown", (event) => {
    ripples.push({ ...local(event), born: performance.now() });
  });
  return (time: number) => {
    eased.x += (target.x - eased.x) * 0.18;
    eased.y += (target.y - eased.y) * 0.18;
    eased.force += (target.force - eased.force) * 0.1;
    ripples = ripples.filter((ripple) => (time - ripple.born) / 1000 < rippleLife);
    return {
      pointer: eased,
      ripples: ripples.map(({ x, y, born }) => ({ x, y, age: (time - born) / 1000 })),
    };
  };
}

export function stage(canvas: HTMLCanvasElement, painter: Painter, fps = 30): void {
  const still = prefersReducedMotion();
  const sample = trackPointer(canvas.parentElement ?? canvas, canvas);
  const interval = 1000 / fps - 4;
  let visible = false;
  let request = 0;
  let painted = 0;

  const draw = (time: number) => {
    painter.draw({ seconds: still ? 0 : time / 1000, ...sample(time) });
  };
  const loop = (time: number) => {
    request = requestAnimationFrame(loop);
    if (time - painted < interval) return;
    painted = time;
    draw(time);
  };
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const styles = getComputedStyle(canvas);
    painter.resize({
      width,
      height,
      ratio: Math.min(window.devicePixelRatio, 2),
      color: styles.color,
      accent: styles.accentColor,
    });
    draw(painted);
  };

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting === true;
    cancelAnimationFrame(request);
    if (visible && !still) request = requestAnimationFrame(loop);
  }).observe(canvas);
  void document.fonts.ready.then(resize);
}
