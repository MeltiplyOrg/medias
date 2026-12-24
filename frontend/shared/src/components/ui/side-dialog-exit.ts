import * as React from "react";
import { prefersReducedMotion } from "@medias/ui/effects";

const EXIT_LIMIT_MS = 600;

function leave(source: HTMLElement) {
  const ghost = source.cloneNode(true);
  if (!(ghost instanceof HTMLElement)) return;
  ghost.removeAttribute("role");
  ghost.removeAttribute("data-state");
  ghost.removeAttribute("data-starting-style");
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  ghost.setAttribute("data-leaving", "");
  const scrolled = source.querySelector("[data-side-dialog-body]")?.scrollTop ?? 0;
  queueMicrotask(() => {
    if (source.isConnected) return;
    ghost.style.translate = "0 0";
    document.body.append(ghost);
    const body = ghost.querySelector("[data-side-dialog-body]");
    if (body) body.scrollTop = scrolled;
    void ghost.offsetWidth;
    ghost.style.translate = "";
    ghost.setAttribute("data-ending-style", "");
    const remove = () => ghost.remove();
    const [slide] = ghost.getAnimations();
    if (!slide) return remove();
    window.setTimeout(remove, EXIT_LIMIT_MS);
    void slide.finished.then(remove, remove);
  });
}

export function useExitOnRemoval(open: boolean, node: HTMLElement | null) {
  React.useLayoutEffect(() => {
    if (!open || !node) return;
    return () => {
      if (!prefersReducedMotion()) leave(node);
    };
  }, [open, node]);
}
