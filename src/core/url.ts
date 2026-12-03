/** The parts of an absolute URL the SDK compares. */
export interface URLParts {
  /** Lower case, without the colon. */
  readonly scheme: string;
  /** Lower case. Empty for a URL with no authority, such as `myapp:/return`. */
  readonly host: string;
  /** The port as written, or `undefined` when the URL names none. */
  readonly port: string | undefined;
  /** The path with its percent-escapes decoded. */
  readonly path: string;
}

// The authority is optional: an app's own scheme is often written `myapp:/return`.
const PARTS = /^([a-z][a-z0-9+.-]*):(?:\/\/([^/?#]*))?([^?#]*)/i;
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/**
 * Splits an absolute URL without the `URL` class: React Native's own `URL` has not
 * always implemented `hostname` and `pathname`, and the result must be the same on
 * every engine.
 */
export function parseURL(text: string): URLParts | undefined {
  const match = PARTS.exec(text.trim());
  if (!match) return undefined;
  const authority = (match[2] ?? '').replace(/^[^@]*@/, '');
  const portMatch = /:(\d*)$/.exec(authority);
  const host = portMatch ? authority.slice(0, portMatch.index) : authority;
  const rawPath = match[3] ?? '';
  let path = rawPath;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    // A path with a stray percent sign is compared as written.
  }
  return {
    scheme: (match[1] ?? '').toLowerCase(),
    host: host.toLowerCase(),
    port: portMatch?.[1] ? portMatch[1] : undefined,
    path,
  };
}

/** The scheme of a URL, lower case, or `undefined` when the text has none. */
export function schemeOf(text: string): string | undefined {
  return SCHEME.exec(text.trim())?.[1]?.toLowerCase();
}
