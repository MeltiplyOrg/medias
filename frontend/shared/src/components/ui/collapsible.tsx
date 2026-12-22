import * as React from "react";
import {
  Collapsible as CollapsibleRoot,
  CollapsiblePanel,
  CollapsibleTrigger as CollapsibleTriggerPrimitive,
} from "@ui-sdk/react/collapsible";
import { cn } from "@medias/ui/utils";

type CollapsibleRootProps = React.ComponentPropsWithoutRef<typeof CollapsibleRoot>;

export interface CollapsibleProps extends Omit<CollapsibleRootProps, "onOpenChange"> {
  onOpenChange?: (open: boolean) => void;
}

export function Collapsible({ onOpenChange, ...props }: CollapsibleProps) {
  return (
    <CollapsibleRoot
      onOpenChange={onOpenChange ? (open) => onOpenChange(open) : undefined}
      {...props}
    />
  );
}

export function CollapsibleTrigger({ children }: { children: React.ReactElement }) {
  return <CollapsibleTriggerPrimitive render={children} />;
}

export function CollapsibleContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <CollapsiblePanel
      className={cn(
        "h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-400 ease-(--ease-spring) data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none",
        className,
      )}
    >
      {children}
    </CollapsiblePanel>
  );
}
