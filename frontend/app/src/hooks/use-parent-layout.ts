import { useCallback, useState } from "react";

export function useParentLayout<Layout>(pick: (width: number) => Layout) {
  const [layout, setLayout] = useState<Layout>(() => pick(0));
  const ref = useCallback(
    (node: HTMLElement | null) => {
      const frame = node?.parentElement;
      if (!frame || typeof ResizeObserver === "undefined") return;
      const measure = () => setLayout(() => pick(frame.clientWidth));
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(frame);
      return () => observer.disconnect();
    },
    [pick],
  );
  return [ref, layout] as const;
}
