import { createContext } from "react";

export interface ComposeRequests {
  request: () => void;
  subscribe: (handler: () => void) => () => void;
}

export function createComposeRequests(): ComposeRequests {
  let pending = false;
  let listener: (() => void) | null = null;
  return {
    request() {
      if (listener) listener();
      else pending = true;
    },
    subscribe(handler) {
      listener = handler;
      if (pending) {
        pending = false;
        handler();
      }
      return () => {
        if (listener === handler) listener = null;
      };
    },
  };
}

export const ComposeRequestContext = createContext(createComposeRequests());
