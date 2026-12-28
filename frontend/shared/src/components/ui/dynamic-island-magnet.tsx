import { useEffect, useRef, type ReactNode } from "react";
import { animate } from "motion/react";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";

const MAGNET_SPRING = {
  type: "spring",
  stiffness: 420,
  damping: 17,
  restDelta: 0.5,
  restSpeed: 10,
} as const;
const MAGNET_SCALE_SPRING = { ...MAGNET_SPRING, restDelta: 0.003, restSpeed: 0.06 } as const;
const LEAN_SPRING = { type: "spring", stiffness: 300, damping: 16 } as const;
const PULL_RANGE = 280;
const LEAN_X = 6;
const LEAN_Y = 3;
const PULL_X = 64;
const PULL_Y = 44;
const GROWTH = 0.2;
const BEHIND_DIALOG = "[data-dialog-surface], [data-dialog-backdrop], [data-stage-dialog]";
const REST = { x: 0, y: 0 };
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

function pressLeaningControl(event: MouseEvent) {
  const { currentTarget, target } = event;
  if (!(currentTarget instanceof Element) || !(target instanceof Element)) return;
  if (target.closest("button, a")) return;
  const control = currentTarget.querySelector<HTMLElement>("button, a");
  control?.focus({ preventScroll: true });
  control?.click();
}

function useRestingPress() {
  const restingRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const resting = restingRef.current;
    resting?.addEventListener("click", pressLeaningControl);
    return () => resting?.removeEventListener("click", pressLeaningControl);
  }, []);

  return restingRef;
}

function rest(body: HTMLElement) {
  const label = body.querySelector<HTMLElement>("[data-magnet-label]");
  body.dataset.energy = "0";
  animate(body, { ...REST, scaleX: 1, scaleY: 1 }, MAGNET_SPRING);
  if (label) animate(label, REST, LEAN_SPRING);
}

function followPointer(anchor: HTMLElement, body: HTMLElement) {
  const label = body.querySelector<HTMLElement>("[data-magnet-label]");
  let pull = { x: 0, y: 0 };
  let lean = { x: 0, y: 0 };
  let closeness = 0;
  let pressed = false;
  const settle = () => {
    const grown = 1 + GROWTH * closeness;
    body.dataset.energy = closeness.toFixed(3);
    animate(
      body,
      { ...pull, scaleX: pressed ? grown * 0.98 : grown, scaleY: pressed ? grown * 0.9 : grown },
      { ...MAGNET_SPRING, scaleX: MAGNET_SCALE_SPRING, scaleY: MAGNET_SCALE_SPRING },
    );
    if (label) animate(label, lean, LEAN_SPRING);
  };
  const release = () => {
    if (!closeness && !pressed) return;
    pull = { x: 0, y: 0 };
    lean = { x: 0, y: 0 };
    closeness = 0;
    pressed = false;
    settle();
  };
  const follow = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    if (event.target instanceof Element && event.target.closest(BEHIND_DIALOG)) return release();
    const box = anchor.getBoundingClientRect();
    if (!box.width) return;
    const x = event.clientX - (box.left + box.width / 2);
    const y = event.clientY - (box.top + box.height / 2);
    const gap = Math.hypot(
      Math.max(Math.abs(x) - box.width / 2, 0),
      Math.max(Math.abs(y) - box.height / 2, 0),
    );
    if (gap >= PULL_RANGE) {
      release();
      return;
    }
    closeness = 1 - gap / PULL_RANGE;
    const strength = Math.sqrt(closeness);
    pull = { x: clamp(x * 0.5, PULL_X) * strength, y: clamp(y * 0.6, PULL_Y) * strength };
    lean = { x: clamp(x * 0.15, LEAN_X) * strength, y: clamp(y * 0.2, LEAN_Y) * strength };
    settle();
  };
  const press = () => {
    pressed = true;
    settle();
  };
  const lift = () => {
    if (!pressed) return;
    pressed = false;
    settle();
  };
  window.addEventListener("pointermove", follow, { passive: true });
  window.addEventListener("pointerup", lift);
  anchor.addEventListener("pointerdown", press);
  document.documentElement.addEventListener("pointerleave", release);
  return () => {
    window.removeEventListener("pointermove", follow);
    window.removeEventListener("pointerup", lift);
    anchor.removeEventListener("pointerdown", press);
    document.documentElement.removeEventListener("pointerleave", release);
  };
}

export function DynamicIslandMagnet({
  children,
  still = false,
}: {
  children: ReactNode;
  still?: boolean;
}) {
  const reducedMotion = useReducedMotionPreference();
  const anchorRef = useRestingPress();
  const bodyRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const anchor = anchorRef.current;
    const body = bodyRef.current;
    if (!anchor || !body || reducedMotion) return;
    if (still) return rest(body);
    return followPointer(anchor, body);
  }, [anchorRef, reducedMotion, still]);

  return (
    <span ref={anchorRef} className="flex">
      <span ref={bodyRef} className="flex">
        {children}
      </span>
    </span>
  );
}
