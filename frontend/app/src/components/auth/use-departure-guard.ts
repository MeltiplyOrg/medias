import { useEffect, type RefObject } from "react";
import { deepEqual, useBlocker } from "@tanstack/react-router";

export function useDepartureGuard(blocked: boolean, allowed?: RefObject<boolean>) {
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      blocked &&
      !allowed?.current &&
      (current.pathname !== next.pathname || !deepEqual(current.search, next.search)),
    enableBeforeUnload: false,
    withResolver: true,
  });
  useEffect(() => {
    if (!blocked) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (allowed?.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [blocked, allowed]);
  useEffect(() => {
    if (blocker.status === "blocked" && !blocked) blocker.reset();
  }, [blocker, blocked]);
  return blocker;
}
