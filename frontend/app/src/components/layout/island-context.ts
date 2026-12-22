import { createContext } from "react";

export interface Island {
  slot: HTMLElement | null;
  claim: () => () => void;
}

export const IslandContext = createContext<Island | null>(null);
