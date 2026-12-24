import { useLayoutEffect, useState, type RefObject } from "react";

const GRID_MIN_WIDTH = 704;
const GRID_MIN_HEIGHT = 420;

export function useCompactCalendar(ref: RefObject<HTMLElement | null>): boolean {
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    function measure() {
      const width = element?.clientWidth ?? 0;
      const height = element?.clientHeight ?? 0;
      if (width) setCompact(width < GRID_MIN_WIDTH || (height > 0 && height < GRID_MIN_HEIGHT));
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [ref]);
  return compact;
}
