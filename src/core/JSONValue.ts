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

// A JSON number, wherever one can start outside a string.
const NUMBER = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

/**
 * Reads JSON text. `undefined` when the text is not JSON.
 *
 * A whole number too large for a JavaScript number is read as a string of its own
 * digits. `JSON.parse` rounds such a number without a word, and an id is not a
 * quantity: an 18-digit `PaymentID` sent as a number reads back as the digits sent.
 */
export function parseJSON(text: string): unknown {
  try {
    return JSON.parse(withLargeIntegersQuoted(text));
  } catch {
    return undefined;
  }
}

function withLargeIntegersQuoted(text: string): string {
  let result = '';
  let copied = 0;
  let index = 0;
  while (index < text.length) {
    const character = text.charAt(index);
    if (character === '"') {
      index = endOfString(text, index);
      continue;
    }
    NUMBER.lastIndex = index;
    const literal = NUMBER.exec(text)?.[0];
    if (literal === undefined) {
      index += 1;
      continue;
    }
    if (/^-?\d+$/.test(literal) && !Number.isSafeInteger(Number(literal))) {
      result += `${text.slice(copied, index)}"${literal}"`;
      copied = index + literal.length;
    }
    index += literal.length;
  }
  return result + text.slice(copied);
}

/** The index after the string that opens at `start`. */
function endOfString(text: string, start: number): number {
  let index = start + 1;
  while (index < text.length && text.charAt(index) !== '"') {
    index += text.charAt(index) === '\\' ? 2 : 1;
  }
  return index + 1;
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
