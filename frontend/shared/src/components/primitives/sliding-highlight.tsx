import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LazyMotion, domAnimation, m } from "motion/react";
import { cn } from "@medias/ui/utils";
import { useReducedMotionPreference } from "./use-reduced-motion";

const ACTIVE_ATTRIBUTES = [
  "data-highlighted",
  "data-focused",
  "data-hovered",
  "data-state",
  "aria-pressed",
  "aria-checked",
  "aria-selected",
  "data-selected",
];

const useMeasureEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface ItemBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

const BOX_EPSILON = 0.01;

function isSameBox(a: ItemBox, b: ItemBox): boolean {
  return (
    Math.abs(a.top - b.top) < BOX_EPSILON &&
    Math.abs(a.left - b.left) < BOX_EPSILON &&
    Math.abs(a.width - b.width) < BOX_EPSILON &&
    Math.abs(a.height - b.height) < BOX_EPSILON
  );
}

function layoutScale(rendered: number, layout: number): number {
  const scale = layout && rendered ? rendered / layout : 1;
  return Math.abs(scale - 1) < 0.005 ? 1 : scale;
}

function measureRelativeBox(parent: HTMLElement, item: HTMLElement): ItemBox {
  const parentRect = parent.getBoundingClientRect();
  const itemRect = item.getBoundingClientRect();
  const scaleX = layoutScale(parentRect.width, parent.offsetWidth);
  const scaleY = layoutScale(parentRect.height, parent.offsetHeight);
  return {
    top: (itemRect.top - parentRect.top) / scaleY + parent.scrollTop,
    left: (itemRect.left - parentRect.left) / scaleX + parent.scrollLeft,
    width: itemRect.width / scaleX,
    height: itemRect.height / scaleY,
  };
}

function findActiveItem(container: HTMLElement, activeSelector: string): HTMLElement | null {
  for (const raw of activeSelector.split(",")) {
    const selector = raw.trim();
    if (!selector) continue;
    const match = container.querySelector<HTMLElement>(selector);
    if (match) return match;
  }
  return null;
}

interface ContainerSubscriptionOptions {
  container: HTMLElement;
  itemSelector: string;
  activeSelector: string;
  deferUntilInteraction: boolean;
  mountedRef: React.RefObject<boolean>;
  hasInteractedRef: React.RefObject<boolean>;
  activeItemRef: React.RefObject<HTMLElement | null>;
  resizeObserverRef: React.RefObject<ResizeObserver | null>;
  commit: (item: HTMLElement | null, moves: boolean) => void;
}

function attachInteractionListeners(
  container: HTMLElement,
  itemSelector: string,
  hasInteractedRef: React.RefObject<boolean>,
  activeItemRef: React.RefObject<HTMLElement | null>,
  commit: (item: HTMLElement | null, moves: boolean) => void,
): () => void {
  const interactionRoot =
    container.closest<HTMLElement>("[data-slot='menu-content'], [data-slot='select-content']") ??
    container.parentElement ??
    container;
  const handlePointerMove = (event: PointerEvent) => {
    hasInteractedRef.current = true;
    const item =
      document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(itemSelector) ??
      null;
    if (!item || !container.contains(item) || item === activeItemRef.current) return;
    commit(item, true);
  };
  const handlePointerLeave = () => {
    hasInteractedRef.current = false;
    commit(null, false);
  };
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof Node && interactionRoot.contains(event.target)) {
      hasInteractedRef.current = true;
    }
  };
  container.addEventListener("pointermove", handlePointerMove);
  container.addEventListener("pointerleave", handlePointerLeave);
  document.addEventListener("keydown", handleKeyDown, true);
  return () => {
    container.removeEventListener("pointermove", handlePointerMove);
    container.removeEventListener("pointerleave", handlePointerLeave);
    document.removeEventListener("keydown", handleKeyDown, true);
  };
}

function subscribeHighlightContainer({
  container,
  itemSelector,
  activeSelector,
  deferUntilInteraction,
  mountedRef,
  hasInteractedRef,
  activeItemRef,
  resizeObserverRef,
  commit,
}: ContainerSubscriptionOptions): () => void {
  const syncActive = () => {
    const item = findActiveItem(container, activeSelector);
    if (item) commit(item, item !== activeItemRef.current);
  };
  const remeasure = () => {
    if (activeItemRef.current) commit(activeItemRef.current, false);
  };
  const observer = new MutationObserver(() => {
    if (deferUntilInteraction && !hasInteractedRef.current) return;
    syncActive();
  });
  observer.observe(container, {
    attributes: true,
    attributeFilter: ACTIVE_ATTRIBUTES,
    childList: true,
    characterData: true,
    subtree: true,
  });
  if (typeof ResizeObserver !== "undefined" && resizeObserverRef.current === null) {
    resizeObserverRef.current = new ResizeObserver(remeasure);
  }
  resizeObserverRef.current?.observe(container);
  container.addEventListener("scroll", remeasure, { passive: true });
  window.addEventListener("resize", remeasure);
  const remeasureIfMounted = () => {
    if (mountedRef.current) remeasure();
  };
  document.fonts?.ready.then(remeasureIfMounted, remeasureIfMounted);
  let detachInteraction: (() => void) | null = null;
  if (deferUntilInteraction) {
    detachInteraction = attachInteractionListeners(
      container,
      itemSelector,
      hasInteractedRef,
      activeItemRef,
      commit,
    );
  } else {
    syncActive();
  }
  return () => {
    mountedRef.current = false;
    observer.disconnect();
    resizeObserverRef.current?.disconnect();
    resizeObserverRef.current = null;
    container.removeEventListener("scroll", remeasure);
    window.removeEventListener("resize", remeasure);
    detachInteraction?.();
  };
}

const TRAVEL_SPRING = { type: "spring", stiffness: 450, damping: 32, mass: 0.8 } as const;

const NO_TRAVEL = { duration: 0 } as const;

export interface SlidingHighlightProps {
  containerRef: React.RefObject<HTMLElement | null>;
  itemSelector?: string;
  activeSelector?: string;
  axis?: "x" | "y" | "both";
  deferUntilInteraction?: boolean;
  className?: string;
}

interface Placement {
  box: ItemBox | null;
  travelling: boolean;
  visible: boolean;
}

const UNPLACED: Placement = { box: null, travelling: false, visible: false };

function useSlidingHighlightController({
  containerRef,
  itemSelector,
  activeSelector,
  deferUntilInteraction,
}: Required<
  Pick<
    SlidingHighlightProps,
    "containerRef" | "itemSelector" | "activeSelector" | "deferUntilInteraction"
  >
>) {
  const mountedRef = useRef(true);
  const [placement, setPlacement] = useState(UNPLACED);
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const activeItemRef = useRef<HTMLElement | null>(null);
  const targetRef = useRef<ItemBox | null>(null);
  const hasInteractedRef = useRef(false);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);

  const resolveContainer = useCallback(
    (): HTMLElement | null => containerRef.current ?? highlightRef.current?.parentElement ?? null,
    [containerRef],
  );

  const commit = useCallback(
    (item: HTMLElement | null, moves: boolean) => {
      const container = resolveContainer();
      if (!container || !item || !container.contains(item)) {
        activeItemRef.current = null;
        targetRef.current = null;
        setPlacement((current) => ({ ...current, travelling: false, visible: false }));
        return;
      }
      const nextBox = measureRelativeBox(highlightRef.current?.parentElement ?? container, item);
      const previous = targetRef.current;
      if (!moves && previous && isSameBox(previous, nextBox)) return;
      targetRef.current = nextBox;
      activeItemRef.current = item;
      resizeObserverRef.current?.observe(item);
      const travelling = moves && previous !== null && previous.width > BOX_EPSILON;
      setPlacement({ box: nextBox, travelling, visible: true });
    },
    [resolveContainer],
  );

  useMeasureEffect(() => {
    mountedRef.current = true;
    const container = resolveContainer();
    if (!container) return;
    return subscribeHighlightContainer({
      container,
      itemSelector,
      activeSelector,
      deferUntilInteraction,
      mountedRef,
      hasInteractedRef,
      activeItemRef,
      resizeObserverRef,
      commit,
    });
  }, [activeSelector, commit, deferUntilInteraction, itemSelector, resolveContainer]);

  return { highlightRef, ...placement };
}

function highlightTarget(
  axis: "x" | "y" | "both",
  box: { top: number; left: number; width: number },
) {
  if (axis === "x") return { x: box.left, width: box.width };
  if (axis === "y") return { y: box.top };
  return { x: box.left, y: box.top, width: box.width };
}

export function SlidingHighlight({
  containerRef,
  itemSelector = "[data-dropdown-item]",
  activeSelector = "[data-highlighted]",
  axis = "y",
  deferUntilInteraction = false,
  className,
}: SlidingHighlightProps) {
  const prefersReducedMotion = useReducedMotionPreference();
  const { highlightRef, box, travelling, visible } = useSlidingHighlightController({
    containerRef,
    itemSelector,
    activeSelector,
    deferUntilInteraction,
  });
  const move = travelling && !prefersReducedMotion ? TRAVEL_SPRING : NO_TRAVEL;
  const wraps = axis === "both";
  const { top, left, width, height } = box ?? { top: 0, left: 0, width: 0, height: 0 };

  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        ref={highlightRef}
        aria-hidden
        className={cn(
          "pointer-events-none absolute z-0 rounded-control border border-line-soft bg-hover shadow-xs",
          className,
        )}
        style={
          axis === "y"
            ? { top: 0, left, width, height }
            : { left: 0, top: wraps ? 0 : undefined, height: wraps ? height : undefined }
        }
        initial={false}
        animate={{
          ...highlightTarget(axis, { top, left, width }),
          opacity: visible && box ? 1 : 0,
        }}
        transition={{
          x: move,
          y: move,
          width: move,
          opacity: { duration: 0.14, ease: "easeOut" },
        }}
      />
    </LazyMotion>
  );
}
