import * as React from "react";
import { domAnimation, LazyMotion, m } from "motion/react";
import { cn } from "@medias/ui/utils";
import { useContentSize } from "../primitives/use-content-size";
import { useReducedMotionPreference } from "../primitives/use-reduced-motion";

const RESIZE_SPRING = { type: "spring", stiffness: 420, damping: 36 } as const;
const INSTANT = { duration: 0 } as const;

export function MorphHeight({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}): React.ReactElement {
  const reducedMotion = useReducedMotionPreference();
  const { contentRef, size } = useContentSize();
  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        className={cn("overflow-hidden", className)}
        initial={false}
        animate={{ height: size?.height ?? "auto" }}
        transition={reducedMotion ? INSTANT : RESIZE_SPRING}
      >
        <div ref={contentRef} className="flow-root">
          {children}
        </div>
      </m.div>
    </LazyMotion>
  );
}
