import type { ReturnURLs } from '../core';
import { schemeOf } from '../core/url';

/** What the payment web view does with a navigation it is asked about. */
export type NavigationDecision =
  /** Load it. */
  | 'allow'
  /** Hand it to the system and stay on the page: a banking app's link. */
  | 'open'
  /** Hesabe reached a return URL: the payment flow is over. Never loaded. */
  | 'returned';

/** The documents a frame keeps for itself. */
const INLINE_SCHEMES = ['about', 'blob', 'data', 'javascript'];

/**
 * Decides one navigation of the payment page.
 *
 * @param isMainFrame `false` for a frame inside the page. Android does not say, and
 *   every navigation is then treated as the page's own.
 */
export function decideNavigation(
  url: string,
  isMainFrame: boolean,
  returnURLs: ReturnURLs,
): NavigationDecision {
  // The return URL is never loaded: a slow or missing page on the merchant's
  // site must not strand a customer who has paid. It is tested first, because a
  // return URL may have the app's own scheme, which is otherwise a link to an app.
  if (isMainFrame && returnURLs.matches(url)) return 'returned';

  // KNET and several issuers hand 3-D Secure to a banking app over a custom scheme,
  // and on Android over an intent: address. A web view drops those and the customer
  // is left on a dead page. Frames keep their about:, blob: and data: documents.
  const scheme = schemeOf(url);
  if (scheme !== undefined && scheme !== 'http' && scheme !== 'https') {
    if (!isMainFrame || INLINE_SCHEMES.includes(scheme)) return 'allow';
    return 'open';
  }
  return 'allow';
}

/** True for a URL the SDK hands to the system instead of the web view. */
export function isExternal(url: string): boolean {
  const scheme = schemeOf(url);
  return (
    scheme !== undefined &&
    scheme !== 'http' &&
    scheme !== 'https' &&
    !INLINE_SCHEMES.includes(scheme)
  );
}

/** One thing to try when a page asks for an app. */
export type ExternalStep =
  /** Hand the address to the system: an app opens it, or nothing does. */
  | { readonly kind: 'system'; readonly url: string }
  /** Load the address in the payment web view, which holds the payment's session. */
  | { readonly kind: 'page'; readonly url: string };

/**
 * What to try, in order, when a page asks for an app. The first step that works is the
 * last one taken.
 *
 * A custom-scheme URL is handed to the system as it is. An Android `intent:` address is
 * not one the system opens from a string: it names the app's own scheme, sometimes a
 * web page to fall back to, and sometimes the app's package. The app is tried first.
 * The web page comes next and is loaded in the payment web view, as a browser does: in
 * another browser the bank would not know the customer, and the return would happen
 * there. With no web page, the package is tried as its page in the app store.
 */
export function externalSteps(url: string): ExternalStep[] {
  if (schemeOf(url) !== 'intent') return [{ kind: 'system', url }];

  const marker = url.indexOf('#Intent;');
  if (marker < 0) return [];
  const target = url.slice('intent:'.length, marker);
  const extras = new Map<string, string>();
  for (const part of url.slice(marker + '#Intent;'.length).split(';')) {
    const equals = part.indexOf('=');
    if (equals > 0) extras.set(part.slice(0, equals), part.slice(equals + 1));
  }

  const steps: ExternalStep[] = [];
  const scheme = extras.get('scheme');
  if (scheme !== undefined && /^[a-z][a-z0-9+.-]*$/i.test(scheme) && target.startsWith('//')) {
    steps.push({ kind: 'system', url: `${scheme}:${target}` });
  }
  const fallback = decoded(extras.get('S.browser_fallback_url'));
  if (fallback !== undefined && /^https:\/\//i.test(fallback)) {
    steps.push({ kind: 'page', url: fallback });
    return steps;
  }
  const appPackage = extras.get('package');
  if (appPackage !== undefined && /^[A-Za-z0-9._]+$/.test(appPackage)) {
    steps.push({ kind: 'system', url: `market://details?id=${appPackage}` });
  }
  return steps;
}

function decoded(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}
