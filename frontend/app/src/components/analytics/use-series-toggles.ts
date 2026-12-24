import { useState } from "react";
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
  const hidden = new Set(charted.filter((key) => stored.has(key)));
  return {
    charted,
    hidden,
    focus: focus && !hidden.has(focus) ? focus : undefined,
    onFocus: setFocus,
    onToggle,
  };
}
