import { useState } from "react";

export interface SeriesToggles<Key extends string> {
  charted: readonly Key[];
  hidden: ReadonlySet<Key>;
  focus: Key | undefined;
  onToggle: (key: Key) => void;
  onFocus: (key: Key | undefined) => void;
}

export function useSeriesToggles<Key extends string>(charted: readonly Key[]): SeriesToggles<Key> {
  const [hidden, setHidden] = useState<ReadonlySet<Key>>(() => new Set());
  const [focus, setFocus] = useState<Key>();
  return {
    charted,
    hidden,
    focus: focus && !hidden.has(focus) ? focus : undefined,
    onFocus: setFocus,
    onToggle: (key) =>
      setHidden((current) => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  };
}
