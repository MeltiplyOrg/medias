import { prefersReducedMotion } from "@medias/ui/effects";

function mount(collage: HTMLElement) {
  const stage = collage.parentElement ?? collage;
  const place = (x: number, y: number) => {
    stage.style.setProperty("--drift-x", x.toFixed(3));
    stage.style.setProperty("--drift-y", y.toFixed(3));
  };
  stage.addEventListener("pointermove", ({ clientX, clientY }) => {
    const box = stage.getBoundingClientRect();
    place((clientX - box.left) / box.width - 0.5, (clientY - box.top) / box.height - 0.5);
  });
  stage.addEventListener("pointerleave", () => place(0, 0));
}

if (!prefersReducedMotion())
  document.querySelectorAll<HTMLElement>("[data-collage]").forEach(mount);
