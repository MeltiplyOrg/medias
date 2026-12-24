import { useEffect, useRef, useState } from "react";

export function useSetupStep(mode: string) {
  const [state, setState] = useState({ mode, step: 0 });
  if (state.mode !== mode) setState({ mode, step: 0 });
  const step = state.mode === mode ? state.step : 0;
  const formRef = useRef<HTMLFormElement>(null);
  const visited = useRef(0);
  useEffect(() => {
    if (visited.current === step) return;
    visited.current = step;
    formRef.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [step]);
  return { step, setStep: (next: number) => setState({ mode, step: next }), formRef };
}
