import { m } from "motion/react";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { cn } from "@medias/ui/utils";

const POP = { type: "spring", stiffness: 340, damping: 22 } as const;

export function StageWindow({
  spot,
  title,
  className,
  children,
}: {
  spot: string;
  title?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotionPreference();
  return (
    <m.div
      data-stage-spot={spot}
      initial={reducedMotion ? false : { opacity: 0, scale: 0.85, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={POP}
      className={cn(
        "absolute w-80 overflow-hidden rounded-card border border-line bg-surface text-ink shadow-overlay",
        className,
      )}
    >
      {title && (
        <div className="border-b border-line bg-canvas px-4 py-2 text-xs font-medium text-ink-3">
          {title}
        </div>
      )}
      <div className="space-y-3 p-4">{children}</div>
    </m.div>
  );
}
