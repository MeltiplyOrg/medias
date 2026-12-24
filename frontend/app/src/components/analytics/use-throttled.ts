import { useEffect, useRef, useState } from "react";

export function useThrottled<Value>(value: Value, interval: number): Value {
  const [shown, setShown] = useState(value);
  const shownAt = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        shownAt.current = performance.now();
        setShown(() => value);
      },
      Math.max(0, shownAt.current + interval - performance.now()),
    );
    return () => window.clearTimeout(timer);
  }, [value, interval]);
  return shown;
}
