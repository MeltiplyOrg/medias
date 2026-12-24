import { useCallback, useEffect, useRef, useState } from "react";
import {
  hasCookieConsent,
  readFunctionalStorage,
  subscribeCookieConsent,
  writeFunctionalStorage,
} from "@medias/ui/cookie-consent";

export function useFunctionalPreference(key: string) {
  const [value, setValue] = useState<string | null>(() => readFunctionalStorage(key));
  const valueRef = useRef(value);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(
    () =>
      subscribeCookieConsent(() => {
        if (!hasCookieConsent("functional")) return;
        const stored = readFunctionalStorage(key);
        if (stored !== null) setValue(stored);
        else writeFunctionalStorage(key, valueRef.current);
      }),
    [key],
  );

  const update = useCallback(
    (next: string | null) => {
      setValue(next);
      writeFunctionalStorage(key, next);
    },
    [key],
  );

  return [value, update] as const;
}
