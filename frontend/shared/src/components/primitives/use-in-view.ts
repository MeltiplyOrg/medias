import { useCallback, useState } from "react";

export function useInView(rootMargin = "200px") {
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined");
  const ref = useCallback(
    (node: Element | null) => {
      if (!node || typeof IntersectionObserver === "undefined") return undefined;
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          setInView(true);
          observer.disconnect();
        },
        { rootMargin },
      );
      observer.observe(node);
      return () => observer.disconnect();
    },
    [rootMargin],
  );
  return [ref, inView] as const;
}
