import { useMemo, useState } from "react";
import { useSetPreference } from "@/lib/use-view-preference";

export interface SeriesToggles<Key extends string> {
  charted: readonly Key[];
  hidden: ReadonlySet<Key>;
  focus: Key | undefined;
  onToggle: (key: Key) => void;
  onFocus: (key: Key | undefined) => void;
}

export function useSeriesToggles<Key extends string>(
  name: string,
  charted: readonly Key[],
): SeriesToggles<Key> {
  const [stored, onToggle] = useSetPreference(name);
  const [focus, setFocus] = useState<Key>();
  const hidden = useMemo(
    () => new Set(charted.filter((key) => stored.has(key))),
    [charted, stored],
  );
  const shownFocus = focus && !hidden.has(focus) ? focus : undefined;
  return useMemo(
    () => ({ charted, hidden, focus: shownFocus, onFocus: setFocus, onToggle }),
    [charted, hidden, shownFocus, onToggle],
  );
}
