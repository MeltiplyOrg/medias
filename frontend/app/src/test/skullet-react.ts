import { createElement, type ReactNode } from "react";

export function SkulletProvider({ children }: { children: ReactNode }) {
  return children;
}

export function Skeleton({ children }: { children: ReactNode }) {
  return createElement("div", { "aria-hidden": true, inert: true }, children);
}
