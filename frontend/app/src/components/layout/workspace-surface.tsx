import type { ReactNode } from "react";
import { cn } from "@medias/ui/utils";
import { TopBarActions } from "./top-bar-actions";

interface WorkspaceSurfaceProps {
  title: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

export function WorkspaceSurface({
  title,
  actions,
  children,
  className,
  contentClassName,
}: WorkspaceSurfaceProps) {
  return (
    <div className={cn("flex size-full min-h-0 min-w-0 flex-col bg-surface", className)}>
      <h1 className="sr-only">{title}</h1>
      {actions && <TopBarActions>{actions}</TopBarActions>}
      <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", contentClassName)}>{children}</div>
    </div>
  );
}
