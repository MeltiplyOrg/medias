import { Schema } from "effect";
import { previewObjectSchema, type PreviewObject, type PreviewValue } from "./contract-types";
import { mergeExample } from "./values";

const isObject: (value: PreviewValue) => value is PreviewObject = Schema.is(previewObjectSchema);
const isIdentified = Schema.is(Schema.Struct({ id: Schema.String }));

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
    const created: PreviewObject = { ...merged, id: crypto.randomUUID() };
    if ("effective_permissions" in created && input.permissions !== undefined)
      created.effective_permissions = input.permissions;
    items.unshift(created);
    return { ...body, [field]: created };
  }
  return undefined;
}
