import { useCallback, useRef, useState } from "react";

export interface ContentSize {
  width: number;
  height: number;
}

export function useContentSize() {
  const [size, setSize] = useState<ContentSize | null>(null);
  const observerRef = useRef<ResizeObserver | null>(null);
  const contentRef = useCallback((node: HTMLElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const { offsetWidth: width, offsetHeight: height } = node;
      setSize((current) =>
        current?.width === width && current.height === height ? current : { width, height },
      );
    });
    observer.observe(node);
    observerRef.current = observer;
  }, []);
  return { contentRef, size };
}
