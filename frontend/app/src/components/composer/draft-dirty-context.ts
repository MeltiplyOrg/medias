import { createContext } from "react";

export const DraftDirtyContext = createContext<((dirty: boolean) => void) | null>(null);
