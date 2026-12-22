import { createContext } from "react";

export interface ComposerHeaderSlots {
  status: HTMLElement | null;
  action: HTMLElement | null;
}

export const ComposerHeaderContext = createContext<ComposerHeaderSlots | null>(null);
