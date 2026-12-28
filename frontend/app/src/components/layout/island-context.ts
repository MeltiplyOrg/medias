import { createContext } from "react";

export type IslandMode = "confirm" | "selection" | "preview" | "page" | "pager";
type IslandSlot = "confirm" | "selection" | "preview" | "page" | "before" | "after";
export type IslandPreviewSize = "large" | "medium" | "compact";

export interface Island {
  slots: Record<IslandSlot, HTMLElement | null>;
  paging: boolean;
  previewSize: IslandPreviewSize;
  mode: IslandMode | null;
  claim: (mode: IslandMode) => () => void;
}

export const IslandContext = createContext<Island | null>(null);

export const IslandGroupContext = createContext(false);

export const IslandPagingContext = createContext(false);

export const DrawerSectionActiveContext = createContext(true);
