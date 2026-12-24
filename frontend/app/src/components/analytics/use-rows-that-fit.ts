import { useCallback, useState } from "react";

const FEWEST = 3;
const MOST = 50;

export function rowsThatFit(room: number, rowHeight: number): number {
  return Math.min(MOST, Math.max(FEWEST, Math.floor(room / rowHeight)));
}

export function useRowsThatFit(initial: number) {
  const [rows, setRows] = useState(initial);
  const ref = useCallback(
    (node: HTMLElement | null) => {
      const region = node?.closest<HTMLElement>("[data-fit-region]");
      const content = region?.firstElementChild;
      if (!node || !region || !(content instanceof HTMLElement)) return;
      const measure = () => {
        const body = node.querySelector("tbody");
        if (!body?.offsetHeight) return;
        if (getComputedStyle(body).display === "grid") return setRows(initial);
        const around = content.offsetHeight - body.offsetHeight;
        const room =
          region.clientHeight - around - parseFloat(getComputedStyle(region).paddingBottom);
        setRows(rowsThatFit(room, body.offsetHeight / body.rows.length));
      };
      const observer = new ResizeObserver(measure);
      observer.observe(region);
      observer.observe(content);
      return () => observer.disconnect();
    },
    [initial],
  );
  return [ref, rows] as const;
}
