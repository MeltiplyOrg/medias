import { createContext } from "react";

export type IslandMode = "confirm" | "selection" | "preview" | "page";
export type IslandPreviewSize = "large" | "medium" | "compact";

export interface Island {
  slots: Record<IslandMode, HTMLElement | null>;
  previewSize: IslandPreviewSize;
  mode: IslandMode | null;
  claim: (mode: IslandMode) => () => void;
}

export const IslandContext = createContext<Island | null>(null);

export const IslandGroupContext = createContext(false);

export const DrawerSectionActiveContext = createContext(true);
