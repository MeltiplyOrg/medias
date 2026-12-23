function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/** Replaces unpaired UTF-16 surrogates with U+FFFD so strings survive UTF-8 and JSONB. */
export function toWellFormed(value: string): string {
  let result = "";
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (isHighSurrogate(code)) {
      const next = index + 1 < value.length ? value.charCodeAt(index + 1) : 0;
      if (isLowSurrogate(next)) {
        result += value[index] ?? "";
        result += value[index + 1] ?? "";
        index += 1;
      } else {
        result += "\uFFFD";
      }
    } else if (isLowSurrogate(code)) {
      result += "\uFFFD";
    } else {
      result += value[index] ?? "";
    }
  }
  return result;
}

function sliceWellFormed(value: string, end: number): string {
  if (end >= value.length) return value;
  if (end <= 0) return "";
  const last = value.charCodeAt(end - 1);
  return value.slice(0, isHighSurrogate(last) ? end - 1 : end);
}

/** Truncates to at most `max` UTF-16 units with an ellipsis, never splitting a surrogate pair. */
export function truncate(value: string, max: number): string {
  const wellFormed = toWellFormed(value);
  if (wellFormed.length <= max) return wellFormed;
  if (max <= 1) {
    if (max < 1) return "";
    return isHighSurrogate(wellFormed.charCodeAt(0)) ? "…" : wellFormed.slice(0, 1);
  }
  return `${sliceWellFormed(wellFormed, max - 1)}…`;
}
