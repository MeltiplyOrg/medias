import { useCallback, useLayoutEffect, useMemo, useState, type RefObject } from "react";
import type { Island, IslandMode, IslandPreviewSize } from "./island-context";

const EDGE = 12;
const DRAWER_GAP = 16;
const LARGE_FREE_SPACE = 344;
const MEDIUM_FREE_SPACE = 248;
const WIDTHS: Record<IslandPreviewSize, number> = { large: 320, medium: 224, compact: 112 };

export interface IslandPlacement {
  size: IslandPreviewSize;
  shift: { x: number; y: number; pin?: boolean };
}

const CENTERED: IslandPlacement = { size: "large", shift: { x: 0, y: 0 } };

function useContentOffset(contentRef: RefObject<HTMLElement | null>): number {
  const [offset, setOffset] = useState(0);
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const yielding = () => content.querySelector<HTMLElement>("[data-yields-to-drawer]");
    const update = () => {
      const { left, width } = content.getBoundingClientRect();
      const column = yielding();
      const yielded = column ? Number.parseFloat(getComputedStyle(column).paddingRight) || 0 : 0;
      setOffset(width ? Math.round(left + (width - yielded) / 2 - window.innerWidth / 2) : 0);
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(content);
    const drawers = new MutationObserver(() => {
      const column = yielding();
      if (column) observer?.observe(column);
      update();
    });
    drawers.observe(document.documentElement, { attributeFilter: ["style"] });
    window.addEventListener("resize", update);
    update();
    return () => {
      window.removeEventListener("resize", update);
      drawers.disconnect();
      observer?.disconnect();
    };
  }, [contentRef]);
  return offset;
}

function placeBesideDrawer(): IslandPlacement {
  const viewport = window.innerWidth;
  const drawer = document.querySelector<HTMLElement>("[data-side-dialog]")?.offsetWidth ?? 0;
  const free = viewport - drawer;
  if (free >= MEDIUM_FREE_SPACE) {
    const size = free >= LARGE_FREE_SPACE ? "large" : "medium";
    const x = viewport / 2 - drawer - DRAWER_GAP - WIDTHS[size] / 2;
    return { size, shift: { x, y: 0, pin: true } };
  }
  return {
    size: "compact",
    shift: { x: -(viewport / 2 - WIDTHS.compact / 2 - EDGE), y: 0, pin: true },
  };
}

function usePlacement(
  previewing: boolean,
  contentRef: RefObject<HTMLElement | null>,
): IslandPlacement {
  const [placement, setPlacement] = useState(CENTERED);
  const offset = useContentOffset(contentRef);

  useLayoutEffect(() => {
    if (!previewing) return;
    const update = () => setPlacement(placeBesideDrawer());
    window.addEventListener("resize", update);
    const drawer = document.querySelector("[data-side-dialog]");
    const observer =
      drawer && typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    if (drawer) observer?.observe(drawer);
    update();
    return () => {
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [previewing]);

  return previewing ? placement : { ...CENTERED, shift: { x: offset, y: 0 } };
}

export function useIslandHost(contentRef: RefObject<HTMLElement | null>) {
  const [selectionSlot, setSelectionSlot] = useState<HTMLDivElement | null>(null);
  const [previewSlot, setPreviewSlot] = useState<HTMLDivElement | null>(null);
  const [confirmSlot, setConfirmSlot] = useState<HTMLDivElement | null>(null);
  const [pageSlot, setPageSlot] = useState<HTMLDivElement | null>(null);
  const [beforeSlot, setBeforeSlot] = useState<HTMLDivElement | null>(null);
  const [afterSlot, setAfterSlot] = useState<HTMLDivElement | null>(null);
  const [claims, setClaims] = useState<Record<IslandMode, number>>({
    confirm: 0,
    selection: 0,
    preview: 0,
    page: 0,
    pager: 0,
  });
  const claim = useCallback((mode: IslandMode) => {
    const change = (step: number) =>
      setClaims((current) => ({ ...current, [mode]: current[mode] + step }));
    change(1);
    return () => change(-1);
  }, []);
  const mode =
    (["confirm", "preview", "selection", "page", "pager"] as const).find(
      (name) => claims[name] > 0,
    ) ?? null;
  const paging = claims.pager > 0;
  const placement = usePlacement(mode === "preview", contentRef);
  const island = useMemo<Island>(
    () => ({
      slots: {
        confirm: confirmSlot,
        selection: selectionSlot,
        preview: previewSlot,
        page: pageSlot,
        before: beforeSlot,
        after: afterSlot,
      },
      paging,
      previewSize: placement.size,
      mode,
      claim,
    }),
    [
      afterSlot,
      beforeSlot,
      claim,
      confirmSlot,
      mode,
      pageSlot,
      paging,
      placement.size,
      previewSlot,
      selectionSlot,
    ],
  );

  return {
    island,
    mode,
    placement,
    setConfirmSlot,
    setSelectionSlot,
    setPreviewSlot,
    setPageSlot,
    setBeforeSlot,
    setAfterSlot,
  };
}
