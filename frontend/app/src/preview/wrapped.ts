import { Schema } from "effect";
import { previewObjectSchema, type PreviewObject, type PreviewValue } from "./contract-types";
import { mergeExample } from "./values";

const matchesObject = Schema.is(previewObjectSchema);
const isIdentified = Schema.is(Schema.Struct({ id: Schema.String }));

function isObject(value: PreviewValue): value is PreviewObject {
  return matchesObject(value);
}

export function createWrapped(
  items: PreviewObject[],
  body: PreviewValue,
  input: PreviewObject,
): PreviewObject | undefined {
  if (!isObject(body) || "id" in body) return undefined;
  for (const [field, value] of Object.entries(body)) {
    if (!isObject(value) || !isIdentified(value)) continue;
    const merged = mergeExample(value, input);
    if (!isObject(merged)) return undefined;
    const created = { ...merged, id: crypto.randomUUID() };
    items.unshift(created);
    return { ...body, [field]: created };
  }
  return undefined;
}
