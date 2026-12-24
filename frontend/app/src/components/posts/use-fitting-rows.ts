import { useLayoutEffect, useRef, useState } from "react";

const DEFAULT_ROWS = 6;

export function useFittingRows<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [rows, setRows] = useState(DEFAULT_ROWS);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    function measure() {
      const row = list?.firstElementChild;
      if (!list || !(row instanceof HTMLElement) || row.offsetHeight === 0) return;
      const { paddingTop, paddingBottom } = getComputedStyle(list);
      const room = list.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
      setRows(Math.max(2, Math.floor(room / row.offsetHeight)));
    }
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    measure();
    return () => observer.disconnect();
  }, []);
  return { ref, rows };
}
