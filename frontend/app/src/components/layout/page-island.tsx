import { useContext, useLayoutEffect, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { Button } from "@medias/ui/button";
import { DynamicIslandMagnet } from "@medias/ui/dynamic-island";
import { ShaderOutline } from "@medias/ui/shader-outline";
import { IslandContext } from "./island-context";

export function IslandAction({
  icon: Icon,
  label,
  ...props
}: { icon: LucideIcon; label: string } & Pick<
  ComponentProps<typeof Button>,
  "onClick" | "disabled"
>) {
  return (
    <DynamicIslandMagnet>
      <ShaderOutline>
        <Button
          variant="island-solid"
          className="h-7 px-3 text-xs font-semibold pointer-coarse:min-h-9"
          {...props}
        >
          <span data-magnet-label="" className="inline-flex items-center gap-1.5">
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </span>
        </Button>
      </ShaderOutline>
    </DynamicIslandMagnet>
  );
}

export function PageIsland({ children }: { children: ReactNode }) {
  const island = useContext(IslandContext);
  const claim = island?.claim;
  useLayoutEffect(() => claim?.("page"), [claim]);
  const content = <div className="flex items-center gap-1 px-1.5 py-1">{children}</div>;
  if (!island) return content;
  const slot = island.slots.page;
  return slot ? createPortal(content, slot) : null;
}
