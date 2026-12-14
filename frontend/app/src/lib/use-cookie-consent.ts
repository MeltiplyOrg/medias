import { useSyncExternalStore } from "react";
import { readCookieConsent, subscribeCookieConsent } from "@medias/ui/cookie-consent";

function functionalChoice(): boolean | null {
  return readCookieConsent()?.functional ?? null;
}

export function useFunctionalConsent(): boolean | null {
  return useSyncExternalStore(subscribeCookieConsent, functionalChoice, () => null);
}
