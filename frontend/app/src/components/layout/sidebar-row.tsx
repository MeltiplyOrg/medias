import { forwardRef, type ReactNode } from "react";
import { m } from "motion/react";
import { ChevronDown, Ellipsis } from "lucide-react";
import { Button, type ButtonProps } from "@medias/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@medias/ui/collapsible";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { Tooltip, TooltipContent, TooltipTrigger } from "@medias/ui/tooltip";
import { cn } from "@medias/ui/utils";

const FADE =
  "transition duration-200 ease-out motion-reduce:translate-x-0 motion-reduce:transition-none";

type SidebarRowProps = ButtonProps & {
  collapsed: boolean;
  tip: string;
  active?: boolean;
  glide?: boolean;
};

export const SidebarRow = forwardRef<HTMLButtonElement, SidebarRowProps>(
  ({ collapsed, tip, active = false, glide = true, className, ...props }, ref) => (
    <Tooltip disabled={!collapsed}>
      <TooltipTrigger asChild>
        <Button
          ref={ref}
          variant="ghost"
          data-sidebar-item={glide ? "" : undefined}
          data-glide-ignore={glide ? undefined : ""}
          className={cn(
            "relative z-10 h-control w-full justify-start gap-0 pr-0 pl-1.5 text-left text-(length:--font-size-ui) font-normal hover:bg-transparent",
            active && "z-1 font-medium text-ink",
            className,
          )}
          {...props}
        />
      </TooltipTrigger>
      <TooltipContent side="right">{tip}</TooltipContent>
    </Tooltip>
  ),
);
SidebarRow.displayName = "SidebarRow";

const PILL_SPRING = { type: "spring", stiffness: 420, damping: 32, mass: 0.8 } as const;

export function SidebarActivePill({ layoutId, view }: { layoutId: string; view: string }) {
  const reducedMotion = useReducedMotionPreference();
  return (
    <m.span
      aria-hidden="true"
      data-sidebar-active-pill=""
      layoutId={layoutId}
      layoutDependency={view}
      transition={reducedMotion ? { duration: 0 } : PILL_SPRING}
      className="absolute inset-0 -z-10 rounded-control bg-surface shadow-btn dark:bg-hover-2 dark:shadow-none"
    />
  );
}

export function SidebarIcon({ children }: { children: ReactNode }) {
  return <span className="flex w-10 shrink-0 items-center justify-center">{children}</span>;
}

export function SidebarLabel({
  collapsed,
  children,
  className,
}: {
  collapsed: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "min-w-0 flex-1 truncate text-left",
        FADE,
        collapsed && "-translate-x-2 opacity-0",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function SidebarSection({
  label,
  collapsed,
  open,
  onOpenChange,
  children,
}: {
  label: string;
  collapsed: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger>
        <SidebarRow collapsed={collapsed} tip={label} className="group/section mt-3 h-7 text-ink-3">
          <span
            className={cn(
              "min-w-0 truncate text-(length:--font-size-micro) font-semibold uppercase tracking-wide",
              FADE,
              collapsed && "-translate-x-2 opacity-0",
            )}
          >
            {label}
          </span>
          <span
            aria-hidden="true"
            className={cn("mx-2 h-px min-w-0 flex-1 bg-line", FADE, collapsed && "opacity-0")}
          />
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "mr-2.5 size-3 shrink-0 transition duration-300 ease-(--ease-spring) motion-reduce:transition-none",
              !open && "-rotate-90",
              collapsed && "opacity-0",
              !collapsed && open && "opacity-0 group-hover/section:opacity-100",
              !collapsed && open && "group-focus-visible/section:opacity-100",
            )}
          />
          <span
            aria-hidden="true"
            className={cn(
              "absolute inset-y-0 left-0 flex w-13 items-center justify-center opacity-0",
              FADE,
              collapsed && "opacity-100",
            )}
          >
            {open ? (
              <span className="h-px w-4 rounded-full bg-line-strong" />
            ) : (
              <Ellipsis className="size-4" />
            )}
          </span>
        </SidebarRow>
      </CollapsibleTrigger>
      <CollapsibleContent className="-mx-1.5 px-1.5">
        <div className="flex flex-col gap-0.5">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
