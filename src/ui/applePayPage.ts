import {
  HesabeError,
  type HesabeEnvironment,
  type HesabeSession,
  type PaymentMethod,
} from '../core';
import { parseURL } from '../core/url';

/** The wording on the Apple Pay button. Apple's names. */
export type HesabeApplePayButtonType =
  'plain' | 'buy' | 'check-out' | 'book' | 'subscribe' | 'donate' | 'order';

/**
 * The colours of the Apple Pay button. `automatic` is black in light mode and white
 * in dark mode.
 */
export type HesabeApplePayButtonStyle = 'automatic' | 'black' | 'white' | 'white-outline';

/**
 * The hosted page with this payment's settings in the fragment. Browsers never
 * send the fragment to a server, so the page is the same file for every payment.
 *
 * @throws HesabeError of kind `configuration` when the page is not an https URL.
 */
export function applePayPageURL(
  page: string,
  settings: {
    readonly session: HesabeSession;
    readonly environment: HesabeEnvironment;
    readonly method: PaymentMethod;
    readonly buttonType: HesabeApplePayButtonType;
    readonly buttonStyle: HesabeApplePayButtonStyle;
    readonly language: string | undefined;
  },
): string {
  const parts = parseURL(page);
  if (!parts || parts.host === '') {
    throw HesabeError.configuration('applePayPageURL is not a valid URL');
  }
  if (parts.scheme !== 'https') {
    throw HesabeError.configuration('applePayPageURL must be an https URL');
  }

  const fragment: { [name: string]: string | number } = {
    requestData: settings.session.data,
    environment: settings.environment,
    paymentType: settings.method,
    cancelUrl: applePayCancelURL(page),
    buttonType: settings.buttonType,
  };
  if (settings.buttonStyle !== 'automatic') fragment['buttonStyle'] = settings.buttonStyle;
  if (settings.language !== undefined) fragment['language'] = settings.language;

  return `${withoutFragment(page)}#${escaped(JSON.stringify(fragment))}`;
}

/**
 * Where the page goes when the customer closes the Apple Pay sheet. The app stops
 * the navigation before it loads, so nothing has to exist there.
 */
export function applePayCancelURL(page: string): string {
  const base = withoutFragment(page).replace(/\?.*$/, '');
  const authorityEnd = base.indexOf('/', base.indexOf('://') + 3);
  if (authorityEnd < 0) return `${base}/hesabe-apple-pay-cancelled`;
  return `${base.slice(0, base.lastIndexOf('/') + 1)}hesabe-apple-pay-cancelled`;
}

/** The address without its fragment, which is all a server ever sees of it. */
export function withoutFragment(url: string): string {
  const hash = url.indexOf('#');
  return hash < 0 ? url : url.slice(0, hash);
}

/** Percent-encodes everything but letters and digits, so the fragment is one plain token. */
function escaped(text: string): string {
  return encodeURIComponent(text).replace(
    /[-_.!~*'()]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
