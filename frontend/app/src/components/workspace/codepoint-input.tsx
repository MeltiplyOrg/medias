import {
  codePointLength,
  hasControlCharacters,
  hasSingleLineControlCharacters,
} from "@meltiply/domain";
import { cn } from "@meltiply/ui/utils";
import { useI18n, type TranslationValues } from "@/lib/i18n";

type Translate = (message: string, values?: TranslationValues) => string;

export function singleLineInputError(
  value: string,
  limit: number,
  t: Translate,
  options: { rejectDirectionalControls?: boolean } = {},
): string | null {
  const trimmed = value.trim();
  const hasInvalidControl = options.rejectDirectionalControls
    ? hasSingleLineControlCharacters(trimmed)
    : hasControlCharacters(trimmed);
  if (hasInvalidControl) {
    return options.rejectDirectionalControls
      ? t("Remove line breaks, tabs, and direction control characters.")
      : t("Remove control characters.");
  }
  if (codePointLength(trimmed) > limit) {
    return t("Use at most {limit} characters.", { limit });
  }
  return null;
}

export function CodepointCount({
  className,
  id,
  limit,
  value,
}: {
  className?: string;
  id?: string;
  limit: number;
  value: string;
}) {
  const { t } = useI18n();
  const count = codePointLength(value.trim());
  return (
    <span
      id={id}
      className={cn(
        "text-[11px] tabular-nums",
        count > limit ? "font-medium text-destructive" : "text-ink-3",
        className,
      )}
    >
      {t("{count}/{limit} characters", { count, limit })}
    </span>
  );
}

export function InputError({ id, message }: { id: string; message: string | null }) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs text-destructive" role="alert">
      {message}
    </p>
  );
}
