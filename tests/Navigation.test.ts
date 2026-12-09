import { ReturnURLs } from '../src/core';
import { decideNavigation, externalSteps, isExternal } from '../src/ui/navigation';

// The rules the payment web view applies to every navigation. On iOS they are the iOS
// SDK's. The `intent:` addresses are Android's own.

const returnURLs = new ReturnURLs('https://example.com/hesabe/return');

test('a page of the payment loads', () => {
  expect(decideNavigation('https://sandbox.hesabe.com/payment?data=9e5a', true, returnURLs)).toBe(
    'allow',
  );
  expect(
    decideNavigation('https://www.kpaytest.com.kw/kpg/paymentpage.htm', true, returnURLs),
  ).toBe('allow');
});

test('a return URL ends the payment and is never loaded', () => {
  expect(decideNavigation('https://example.com/hesabe/return?data=9e5a', true, returnURLs)).toBe(
    'returned',
  );
  // A frame that shows the merchant's site is not the end of the payment.
  expect(decideNavigation('https://example.com/hesabe/return?data=9e5a', false, returnURLs)).toBe(
    'allow',
  );
});

test("a return URL with the app's own scheme ends the payment", () => {
  // Tested before the rule for links to an app, which it would otherwise be.
  const withAuthority = new ReturnURLs('myapp://hesabe/return');
  expect(decideNavigation('myapp://hesabe/return?data=9e5a', true, withAuthority)).toBe('returned');
  expect(decideNavigation('myapp://hesabe/other', true, withAuthority)).toBe('open');

  const withoutAuthority = new ReturnURLs('myapp:/return');
  expect(decideNavigation('myapp:/return?data=9e5a', true, withoutAuthority)).toBe('returned');
  expect(decideNavigation('MYAPP:/return/', true, withoutAuthority)).toBe('returned');
  // The same words after `//` are a host, not a path.
  expect(decideNavigation('myapp://return', true, withoutAuthority)).toBe('open');
});

test("a banking app's link goes to the system", () => {
  expect(decideNavigation('bankapp://pay?ref=1', true, returnURLs)).toBe('open');
  expect(decideNavigation('intent://pay#Intent;scheme=bankapp;end', true, returnURLs)).toBe('open');
  expect(isExternal('bankapp://pay?ref=1')).toBe(true);
  expect(isExternal('https://example.com')).toBe(false);
});

test('a frame keeps its own documents', () => {
  expect(decideNavigation('about:blank', true, returnURLs)).toBe('allow');
  expect(decideNavigation('data:text/html,hello', true, returnURLs)).toBe('allow');
  expect(decideNavigation('blob:https://example.com/1', true, returnURLs)).toBe('allow');
  expect(decideNavigation('bankapp://pay', false, returnURLs)).toBe('allow');
  expect(isExternal('about:blank')).toBe(false);
});

test('a custom scheme is handed to the system as it is', () => {
  expect(externalSteps('bankapp://pay?ref=1')).toEqual([
    { kind: 'system', url: 'bankapp://pay?ref=1' },
  ]);
});

test("an intent address tries the app, then its web page in the payment's own web view", () => {
  const intent =
    'intent://pay/3ds?ref=1#Intent;scheme=bankapp;package=com.example.bank;' +
    'S.browser_fallback_url=https%3A%2F%2Fexample.com%2Fbank%3Fref%3D1;end';
  // The page is the last step: a browser does not go on to the store after it.
  expect(externalSteps(intent)).toEqual([
    { kind: 'system', url: 'bankapp://pay/3ds?ref=1' },
    { kind: 'page', url: 'https://example.com/bank?ref=1' },
  ]);
});

test("an intent address with no web page tries the app, then the app's page in the store", () => {
  expect(
    externalSteps('intent://pay/3ds?ref=1#Intent;scheme=bankapp;package=com.example.bank;end'),
  ).toEqual([
    { kind: 'system', url: 'bankapp://pay/3ds?ref=1' },
    { kind: 'system', url: 'market://details?id=com.example.bank' },
  ]);
});

test('an intent address with nothing to open opens nothing', () => {
  expect(externalSteps('intent://pay')).toEqual([]);
  expect(externalSteps('intent://pay#Intent;action=android.intent.action.VIEW;end')).toEqual([]);
  // A fallback that is not an https page is not loaded.
  expect(
    externalSteps('intent://pay#Intent;S.browser_fallback_url=javascript%3Aalert(1);end'),
  ).toEqual([]);
  expect(
    externalSteps('intent://pay#Intent;S.browser_fallback_url=http%3A%2F%2Fexample.com%2Fbank;end'),
  ).toEqual([]);
});
