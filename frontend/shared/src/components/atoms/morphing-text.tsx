import { classic, fade, groups } from "torph";
import { TextMorph } from "torph/react";

const digitPlugins = [classic()] as const;
const labelPlugins = [fade(), groups()] as const;

export interface MorphingTextProps {
  value: string | number;
  locale: Intl.LocalesArgument;
  morphDigits?: boolean;
  accessibleValue?: string;
}

export function MorphingText({ value, locale, morphDigits, accessibleValue }: MorphingTextProps) {
  const text = typeof value === "number" ? value.toLocaleString(locale) : value;
  const digits = morphDigits ?? typeof value === "number";

  const morph = (
    <TextMorph locale={locale} plugins={digits ? digitPlugins : labelPlugins}>
      {text}
    </TextMorph>
  );
  if (accessibleValue === undefined) return morph;
  return (
    <>
      <span aria-hidden="true">{morph}</span>
      <span className="sr-only">{accessibleValue}</span>
    </>
  );
}
