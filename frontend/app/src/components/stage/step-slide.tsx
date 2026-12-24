import { useState } from "react";
import { domAnimation, LazyMotion, m } from "motion/react";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";

const SLIDE = { type: "spring", stiffness: 320, damping: 26 } as const;

export function StepSlide({ step, children }: { step: number; children: React.ReactNode }) {
  const reducedMotion = useReducedMotionPreference();
  const [shown, setShown] = useState({ step, direction: 0 });
  if (shown.step !== step) setShown({ step, direction: step > shown.step ? 1 : -1 });
  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        key={step}
        initial={
          reducedMotion || shown.direction === 0 ? false : { opacity: 0, x: shown.direction * 48 }
        }
        animate={{ opacity: 1, x: 0 }}
        transition={SLIDE}
      >
        {children}
      </m.div>
    </LazyMotion>
  );
}
