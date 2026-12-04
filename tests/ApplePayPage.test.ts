import { HesabeError, HesabeSession, PaymentMethod } from '../src/core';
import { applePayCancelURL, applePayPageURL } from '../src/ui/applePayPage';
import { hex } from './support';

// The address the Apple Pay button loads: the hosted page, with the payment's settings
// in the fragment exactly as `hosting/apple-pay.html` reads them.

const settings = {
  session: new HesabeSession(hex),
  environment: 'production',
  method: PaymentMethod.applePayKNETDebit,
  buttonType: 'buy',
  buttonStyle: 'automatic',
  language: 'en-KW',
} as const;

/** What the page reads: `JSON.parse(decodeURIComponent(location.hash.slice(1)))`. */
function read(url: string): unknown {
  return JSON.parse(decodeURIComponent(url.slice(url.indexOf('#') + 1)));
}

test("the settings travel in the page's fragment", () => {
  const url = applePayPageURL('https://example.com/pay/apple-pay.html', settings);

  expect(url.startsWith('https://example.com/pay/apple-pay.html#')).toBe(true);
  expect(read(url)).toEqual({
    requestData: hex,
    environment: 'production',
    paymentType: 11,
    cancelUrl: 'https://example.com/pay/hesabe-apple-pay-cancelled',
    buttonType: 'buy',
    language: 'en-KW',
  });
  // Letters, digits and percent signs only, so nothing in it can end the fragment.
  expect(url.slice(url.indexOf('#') + 1)).toMatch(/^[A-Za-z0-9%]+$/);
});

test('a button style is sent only when the app chose one', () => {
  const url = applePayPageURL('https://example.com/apple-pay.html', {
    ...settings,
    buttonStyle: 'white-outline',
  });
  expect(read(url)).toMatchObject({ buttonStyle: 'white-outline' });
});

test('the cancel address sits beside the page', () => {
  expect(applePayCancelURL('https://example.com/apple-pay.html?v=2#old')).toBe(
    'https://example.com/hesabe-apple-pay-cancelled',
  );
  expect(applePayCancelURL('https://example.com')).toBe(
    'https://example.com/hesabe-apple-pay-cancelled',
  );
});

test('the page must be served over https', () => {
  const refused = (page: string): HesabeError => {
    try {
      applePayPageURL(page, settings);
    } catch (error) {
      if (error instanceof HesabeError) return error;
    }
    throw new Error('expected a configuration error');
  };

  expect(refused('http://example.com/apple-pay.html').detail).toBe(
    'applePayPageURL must be an https URL',
  );
  expect(refused('apple-pay.html').detail).toBe('applePayPageURL is not a valid URL');
});
