import { useCallback, useMemo } from "react";
import { useFunctionalPreference } from "./use-functional-preference";

export function useViewPreference(name: string) {
  return useFunctionalPreference(`medias.view.${name}`);
}

export function useChoicePreference<Choice extends string | number>(
  name: string,
  choices: readonly Choice[],
  fallback: Choice,
): readonly [Choice, (next: Choice) => void] {
  const [stored, setStored] = useViewPreference(name);
  const kept = choices.find((item) => String(item) === stored);
  const choice = kept === undefined ? fallback : kept;
  return [choice, (next) => setStored(next === fallback ? null : String(next))];
}

export function useSetPreference(
  name: string,
): readonly [ReadonlySet<string>, (item: string) => void] {
  const [stored, setStored] = useViewPreference(name);
  const items: ReadonlySet<string> = useMemo(() => new Set(stored?.split(",")), [stored]);
  const toggle = useCallback(
    (item: string) => {
      const next = new Set(items);
      if (!next.delete(item)) next.add(item);
      setStored(next.size > 0 ? [...next].join(",") : null);
    },
    [items, setStored],
  );
  return [items, toggle];
}
