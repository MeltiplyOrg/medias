import { Children, useContext, useLayoutEffect, type ComponentProps, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@medias/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import { DynamicIslandMagnet } from "@medias/ui/dynamic-island-magnet";
import { ShaderOutline } from "@medias/ui/shader-outline";
import { IslandContext, IslandGroupContext, IslandPagingContext } from "./island-context";
import { IslandPortal } from "./island-portal";

export interface IslandChoice {
  id: string;
  label: string;
  onSelect: () => void;
}

export function ChoiceMenu({
  choices,
  side,
  children,
}: {
  choices?: readonly IslandChoice[];
  side: "top" | "bottom";
  children: ReactNode;
}) {
  if (!choices) return children;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="center">
        {choices.map((choice) => (
          <DropdownMenuItem key={choice.id} onSelect={choice.onSelect}>
            {choice.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function IslandAction({
  icon: Icon,
  label,
  choices,
  ...props
}: { icon: LucideIcon; label: string; choices?: readonly IslandChoice[] } & Pick<
  ComponentProps<typeof Button>,
  "onClick" | "disabled" | "ref"
>) {
  const grouped = useContext(IslandGroupContext);
  const paging = useContext(IslandPagingContext);
  const button = (
    <Button
      variant="island-solid"
      className="h-7 px-3 text-xs font-semibold pointer-coarse:min-h-11 pointer-coarse:px-5"
      {...props}
    >
      <span data-magnet-label="" className="inline-flex items-center gap-1.5">
        <Icon className="size-3.5" aria-hidden="true" />
        {label}
      </span>
    </Button>
  );
  const control = (
    <ChoiceMenu choices={choices} side="top">
      {button}
    </ChoiceMenu>
  );
  if (grouped) return control;
  return (
    <DynamicIslandMagnet still={paging}>
      <ShaderOutline>{control}</ShaderOutline>
    </DynamicIslandMagnet>
  );
}

export function PageIsland({ children }: { children: ReactNode }) {
  const island = useContext(IslandContext);
  const claim = island?.claim;
  useLayoutEffect(() => claim?.("page"), [claim]);
  const content = (
    <IslandPagingContext.Provider value={island?.paging ?? false}>
      <IslandGroupContext.Provider value={Children.toArray(children).length > 1}>
        <div className="flex items-center gap-1 px-1.5 py-1">{children}</div>
      </IslandGroupContext.Provider>
    </IslandPagingContext.Provider>
  );
  if (!island) return content;
  return <IslandPortal slot={island.slots.page}>{content}</IslandPortal>;
}
