/**
 * Any JSON value. A transaction keeps Hesabe's whole record in this form, so it can be
 * shown and stored exactly as Hesabe sent it, including fields the SDK has no name for.
 */
export type JSONValue =
  null | boolean | number | string | readonly JSONValue[] | { readonly [key: string]: JSONValue };

/** A JSON object. */
export type JSONObject = { readonly [key: string]: JSONValue };

/** True for a JSON object: not `null`, not an array. */
export function isJSONObject(value: unknown): value is JSONObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The value as indented JSON with its keys sorted, for a developer to read. */
export function prettyPrinted(value: JSONValue): string {
  return JSON.stringify(sorted(value), null, 2);
}

function sorted(value: JSONValue): JSONValue {
  if (Array.isArray(value)) return (value as readonly JSONValue[]).map(sorted);
  if (!isJSONObject(value)) return value;
  const result: { [key: string]: JSONValue } = {};
  for (const key of Object.keys(value).sort()) {
    result[key] = sorted(value[key] ?? null);
  }
  return result;
}
