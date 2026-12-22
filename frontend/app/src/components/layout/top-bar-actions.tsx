import { useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { TopBarActionsContext } from "./top-bar-actions-context";

export function TopBarActions({ children }: { children: ReactNode }) {
  const slot = useContext(TopBarActionsContext);
  if (slot === undefined) return children;
  return slot && createPortal(children, slot);
}
