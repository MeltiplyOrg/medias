import { context2d } from "./canvas";
import { bayer } from "./math";

const block = 6;
const duration = 950;
const front = 0.07;
const grain = 0.18;

function cover(canvas: HTMLCanvasElement) {
  const context = context2d(canvas);
  canvas.width = Math.ceil(canvas.clientWidth / block);
  canvas.height = Math.ceil(canvas.clientHeight / block);
  const styles = getComputedStyle(canvas);
  return (progress: number) => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    const edge = progress * (1 + front);
    for (let row = 0; row < canvas.height; row++) {
      for (let column = 0; column < canvas.width; column++) {
        const slope = (column / canvas.width) * 0.6 + (row / canvas.height) * 0.4;
        const at = slope * (1 - grain) + bayer(column, row) * grain;
        if (at < edge - front) continue;
        context.fillStyle = at < edge ? styles.accentColor : styles.color;
        context.fillRect(column, row, 1, 1);
      }
    }
  };
}

export function dissolveOnScroll(canvases: Iterable<HTMLCanvasElement>): void {
  const covers = new Map<Element, (progress: number) => void>();
  const play = (canvas: Element, paint: (progress: number) => void) => {
    let began = 0;
    const tick = (time: number) => {
      began ||= time;
      const progress = (time - began) / duration;
      if (progress >= 1) return canvas.remove();
      paint(progress);
      return requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        const paint = covers.get(target);
        if (!isIntersecting || !paint) continue;
        observer.unobserve(target);
        covers.delete(target);
        play(target, paint);
      }
    },
    { threshold: 0.3 },
  );
  for (const canvas of canvases) {
    if (canvas.getBoundingClientRect().top <= window.innerHeight) {
      canvas.remove();
      continue;
    }
    const paint = cover(canvas);
    paint(0);
    covers.set(canvas, paint);
    observer.observe(canvas);
  }
}
