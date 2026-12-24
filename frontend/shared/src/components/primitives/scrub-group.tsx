import { cn } from "@medias/ui/utils";

export function ScrubGroup({
  label,
  className,
  onReset,
  onArrow,
  children,
}: {
  label: string;
  className?: string;
  onReset: () => void;
  onArrow: (key: string) => boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div
      tabIndex={0}
      role="group"
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key === "Escape") return onReset();
        if (onArrow(event.key)) event.preventDefault();
      }}
      onBlur={onReset}
      onGotPointerCapture={(event) => {
        if (event.target instanceof Element) event.target.releasePointerCapture(event.pointerId);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch") onReset();
      }}
      className={cn(
        "flex min-w-0 touch-pan-y select-none flex-col rounded-control outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {children}
    </div>
  );
}
