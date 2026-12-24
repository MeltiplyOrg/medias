import * as React from "react";

const ORIGIN = [
  "--dialog-from-x",
  "--dialog-from-y",
  "--dialog-from-inset",
  "--dialog-from-radius",
] as const;

function aim(surface: HTMLElement, opener: HTMLElement | null): void {
  const box = opener?.isConnected ? opener.getBoundingClientRect() : null;
  if (!opener || !box || box.width <= 0 || box.height <= 0) {
    for (const name of ORIGIN) surface.style.removeProperty(name);
    return;
  }
  const { offsetWidth: width, offsetHeight: height, offsetLeft, offsetTop } = surface;
  const centreY = surface.hasAttribute("data-dialog-top") ? offsetTop + height / 2 : offsetTop;
  const inset = (outer: number, inner: number) => `${Math.max(0, (outer - inner) / 2)}px`;
  const values = [
    `${box.left + box.width / 2 - offsetLeft}px`,
    `${box.top + box.height / 2 - centreY}px`,
    `${inset(height, box.height)} ${inset(width, box.width)}`,
    getComputedStyle(opener).borderTopLeftRadius || "0px",
  ];
  ORIGIN.forEach((name, index) => surface.style.setProperty(name, values[index] ?? ""));
}

export function useDialogOrigin(
  openerRef: React.RefObject<HTMLElement | null>,
): React.RefCallback<HTMLElement> {
  const observerRef = React.useRef<MutationObserver | null>(null);
  return React.useCallback(
    (surface: HTMLElement | null) => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (!surface) return;
      const opener = openerRef.current;
      surface.style.transition = "none";
      aim(surface, opener);
      void surface.offsetWidth;
      surface.style.removeProperty("transition");
      const observer = new MutationObserver(() => {
        if (surface.dataset.state === "closed") aim(surface, opener);
      });
      observer.observe(surface, { attributes: true, attributeFilter: ["data-state"] });
      observerRef.current = observer;
    },
    [openerRef],
  );
}
