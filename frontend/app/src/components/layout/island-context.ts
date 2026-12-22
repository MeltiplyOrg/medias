import { createContext } from "react";

export type IslandMode = "selection" | "preview";
export type IslandPreviewSize = "large" | "medium" | "compact";

export interface Island {
  slots: Record<IslandMode, HTMLElement | null>;
  previewSize: IslandPreviewSize;
  claim: (mode: IslandMode) => () => void;
}

export const IslandContext = createContext<Island | null>(null);

export const DrawerSectionActiveContext = createContext(true);
