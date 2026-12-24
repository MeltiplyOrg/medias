import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { DynamicIslandContent } from "@medias/ui/dynamic-island";

export function IslandPortal({
  slot,
  children,
}: {
  slot: HTMLElement | null;
  children: ReactNode;
}) {
  return slot ? createPortal(<DynamicIslandContent>{children}</DynamicIslandContent>, slot) : null;
}
