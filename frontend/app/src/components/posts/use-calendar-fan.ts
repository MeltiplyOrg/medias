import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type RefObject,
} from "react";
import type { CenterDialogChangeDetails } from "@medias/ui/center-dialog";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";

const CLOSE_MS = 340;
const KEEPS_FAN =
  "[data-stage-dialog], [data-side-dialog], [data-day-fan], [data-island], [data-devbox], [role=dialog], [role=alertdialog], [role=menu], [role=listbox]";

function subscribeToResize(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function viewportSnapshot(): string {
  return `${window.innerWidth}x${window.innerHeight}`;
}

export function useViewportSize() {
  return useSyncExternalStore(subscribeToResize, viewportSnapshot).split("x").map(Number);
}

export function useFanPaging(dateKey: string, total: number, pageSize: number) {
  const [state, setState] = useState({ dateKey, page: 0, direction: 0 });
  if (state.dateKey !== dateKey) {
    setState({ dateKey, page: 0, direction: dateKey > state.dateKey ? 1 : -1 });
  }
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(state.page, pages - 1);
  function turn(next: number) {
    if (next < 0 || next >= pages) return;
    setState({ dateKey, page: next, direction: Math.sign(next - page) });
  }
  return { page, pages, direction: state.direction, turn };
}

export function useFanClose(dateKey: string, onClose: () => void) {
  const reduced = useReducedMotionPreference();
  const [closingKey, setClosingKey] = useState<string | null>(null);
  if (closingKey !== null && closingKey !== dateKey) setClosingKey(null);
  const closing = closingKey === dateKey;

  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onClose, CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  function requestClose() {
    if (reduced) onClose();
    else setClosingKey(dateKey);
  }

  return { closing, requestClose };
}

export function useCloseOnScroll(anchor: Element | null, onScrolled: () => void) {
  const dismiss = useEffectEvent(onScrolled);
  useEffect(() => {
    const onScroll = ({ target }: Event) => {
      if (anchor && target instanceof Node && target.contains(anchor)) dismiss();
    };
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, [anchor]);
}

export function dismissesFan(
  { reason, event }: CenterDialogChangeDetails,
  anchor: Element | null,
): boolean {
  if (reason !== "outside-press") return reason === "escape-key";
  const target = event?.target;
  if (!(target instanceof Element)) return false;
  return Boolean(anchor?.contains(target)) || !target.closest(KEEPS_FAN);
}

export function cardButtons(toolbar: HTMLElement | null, count: number): HTMLElement[] {
  return Array.from(toolbar?.querySelectorAll<HTMLElement>("[data-fan-card]") ?? []).slice(
    0,
    count,
  );
}

export function tabIntoDrawer(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Tab" || event.shiftKey) return;
  const stops = event.currentTarget.querySelectorAll("button:not(:disabled)");
  if (event.target !== stops[stops.length - 1]) return;
  const drawer = document.querySelector<HTMLElement>("[data-side-dialog] button");
  if (!drawer) return;
  event.preventDefault();
  drawer.focus();
}

type Landing = "first" | "last";

interface FanKeyOptions {
  toolbarRef: RefObject<HTMLDivElement | null>;
  dateKey: string;
  page: number;
  pages: number;
  count: number;
  perRow: number;
  turn: (page: number) => void;
  viewing: boolean;
}

export function useFanKeys({
  toolbarRef,
  dateKey,
  page,
  pages,
  count,
  perRow,
  turn,
  viewing,
}: FanKeyOptions) {
  const landingRef = useRef<Landing>("first");

  const focusCard = useEffectEvent(() => {
    if (viewing) return;
    const cards = cardButtons(toolbarRef.current, count);
    cards.at(landingRef.current === "last" ? -1 : 0)?.focus({ preventScroll: true });
    landingRef.current = "first";
  });
  useEffect(() => {
    focusCard();
  }, [dateKey, page]);

  function turnTo(next: number, landing: Landing) {
    if (next < 0 || next >= pages) return;
    landingRef.current = landing;
    turn(next);
  }

  function onKeyDownCapture(event: KeyboardEvent<HTMLElement>) {
    const cards = cardButtons(toolbarRef.current, count);
    const index = cards.findIndex((card) => card === event.target);
    if (index < 0) return;
    const moves = new Map<string, () => void>([
      ["PageUp", () => turnTo(page - 1, "first")],
      ["PageDown", () => turnTo(page + 1, "first")],
      ["ArrowUp", () => cards[index - perRow]?.focus()],
      ["ArrowDown", () => cards[index + perRow]?.focus()],
    ]);
    if (index === 0) moves.set("ArrowLeft", () => turnTo(page - 1, "last"));
    if (index === cards.length - 1) moves.set("ArrowRight", () => turnTo(page + 1, "first"));
    const move = moves.get(event.key);
    if (!move) return;
    move();
    event.preventDefault();
    event.stopPropagation();
  }

  return onKeyDownCapture;
}

export function useDrawerWidth(open: boolean): number {
  const [drawerWidth, setDrawerWidth] = useState(0);
  useLayoutEffect(() => {
    if (!open) return;
    let frame = 0;
    function measure() {
      const drawer = document.querySelector<HTMLElement>("[data-side-dialog]");
      if (drawer) setDrawerWidth(drawer.offsetWidth);
      else frame = requestAnimationFrame(measure);
    }
    measure();
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [open]);
  return open ? drawerWidth : 0;
}
