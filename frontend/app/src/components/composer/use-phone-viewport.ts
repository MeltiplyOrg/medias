import { useSyncExternalStore } from "react";

const PHONE_QUERY = "(width < 40rem)";

function subscribe(notify: () => void) {
  const media = window.matchMedia?.(PHONE_QUERY);
  media?.addEventListener("change", notify);
  return () => media?.removeEventListener("change", notify);
}

export function usePhoneViewport(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(PHONE_QUERY).matches ?? false,
    () => false,
  );
}
