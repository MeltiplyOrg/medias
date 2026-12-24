import { prefersReducedMotion } from "@medias/ui/effects";

import { decodeOnScroll } from "./decode";
import { dissolveOnScroll } from "./dissolve";
import { stage, type Painter } from "./stage";
import { ascii, dither, halftone } from "./textures";
import { wordmark } from "./wordmark";

const painters = {
  ascii,
  dither,
  halftone,
  wordmark,
} satisfies Record<string, (canvas: HTMLCanvasElement) => Painter>;

const isKind = (kind: string): kind is keyof typeof painters => Object.hasOwn(painters, kind);

for (const canvas of document.querySelectorAll<HTMLCanvasElement>("canvas[data-field]")) {
  const kind = canvas.dataset["field"] ?? "";
  if (isKind(kind)) stage(canvas, painters[kind](canvas), kind === "wordmark" ? 60 : 24);
}

const dissolves = document.querySelectorAll<HTMLCanvasElement>("canvas[data-dissolve]");
if (prefersReducedMotion()) {
  dissolves.forEach((canvas) => canvas.remove());
} else {
  dissolveOnScroll(dissolves);
  decodeOnScroll(document.querySelectorAll("[data-decode]"));
}
