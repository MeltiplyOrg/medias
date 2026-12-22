import * as React from "react";
import {
  Collapsible as CollapsibleRoot,
  CollapsiblePanel,
  CollapsibleTrigger as CollapsibleTriggerPrimitive,
} from "@ui-sdk/react/collapsible";
import { cn } from "@medias/ui/utils";

type CollapsibleRootProps = React.ComponentPropsWithoutRef<typeof CollapsibleRoot>;

export interface CollapsibleProps extends Omit<
  CollapsibleRootProps,
  "open" | "onOpenChange" | "onOpenChangeComplete"
> {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
}

const SettledOpenContext = React.createContext(false);

export function Collapsible({ open, onOpenChange, ...props }: CollapsibleProps) {
  const [settledOpen, setSettledOpen] = React.useState(open);
  const [previousOpen, setPreviousOpen] = React.useState(open);
  if (open !== previousOpen) {
    setPreviousOpen(open);
    setSettledOpen(false);
  }

  return (
    <SettledOpenContext.Provider value={open && settledOpen}>
      <CollapsibleRoot
        open={open}
        onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined}
        onOpenChangeComplete={(next) => setSettledOpen(next)}
        {...props}
      />
    </SettledOpenContext.Provider>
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
  const settledOpen = React.useContext(SettledOpenContext);
  return (
    <CollapsiblePanel
      className={cn(
        "h-(--collapsible-panel-height) transition-[height,opacity] duration-400 ease-(--ease-spring) data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none",
        settledOpen ? "overflow-visible" : "overflow-hidden",
        className,
      )}
    >
      {children}
    </CollapsiblePanel>
  );
}
