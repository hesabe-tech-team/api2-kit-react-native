import { Platform } from 'react-native';
import { act } from 'react-test-renderer';

import { HesabeError, HesabePendingPayments, HesabeSession, type PaymentResult } from '../src/core';
import { HesabeCheckoutSheet } from '../src/ui/HesabeCheckoutSheet';
import { SheetBar } from '../src/ui/SheetBar';
import {
  configuration,
  fakeHesabe,
  load,
  mount,
  notFound,
  openPage,
  page,
  paid,
  texts,
  token,
  update,
  wait,
  withTestClock,
} from './render';
import { webViewCalls } from './stubs/WebView';
import { fixture, hex } from './support';

// The checkout sheet as a component, with a stand-in for its web view. The test plays
// the payment page by calling what the web view would call.

withTestClock();

type Renderer = Awaited<ReturnType<typeof mount>>;

/** Another session: the same kind of text, another payment. */
const otherHex = `1f${hex.slice(2)}`;

function sheet(session: HesabeSession | null, results: PaymentResult[]) {
  return (
    <HesabeCheckoutSheet
      configuration={configuration}
      session={session}
      onResult={(result) => results.push(result)}
    />
  );
}

/** Taps Cancel in the sheet's bar and lets the sheet close. */
async function cancel(renderer: Renderer): Promise<void> {
  const bar = renderer.root.findByType(SheetBar);
  act(() => {
    (bar.props as { onCancel: () => void }).onCancel();
  });
  await wait(1500);
}

const kinds = (results: readonly PaymentResult[]) => results.map((result) => result.kind);

const pendingTokens = async () => (await HesabePendingPayments.all()).map((one) => one.token);

/** Plays a load that failed: no connection, or one that dropped. */
function failLoad(renderer: Renderer, description = 'net::ERR_INTERNET_DISCONNECTED'): void {
  const props = openPage(renderer);
  act(() => {
    props.onError({
      preventDefault: () => undefined,
      nativeEvent: { url: props.source.uri, description },
    });
  });
}

afterEach(async () => {
  jest.restoreAllMocks();
  await HesabePendingPayments.resolve(token);
});

// MARK: - The `session` prop

test('the same session presents again after the prop was null', async () => {
  const hesabe = fakeHesabe();
  hesabe.details = [200, fixture('checkout-details-rejected')];
  const results: PaymentResult[] = [];
  const session = new HesabeSession(hex);
  const renderer = await mount(sheet(session, results));
  await wait(1500);
  expect(kinds(results)).toEqual(['notStarted']);

  // What an app does in `onResult`, and then on the customer's next tap.
  await update(renderer, sheet(null, results));
  hesabe.details = [200, fixture('checkout-details')];
  await update(renderer, sheet(session, results));
  expect(hesabe.count('checkout-details')).toBe(2);
  expect(page(renderer)).toBeDefined();

  await cancel(renderer);
  expect(kinds(results)).toEqual(['notStarted', 'canceled']);
});

test('a new object for the session being paid presents nothing new', async () => {
  const hesabe = fakeHesabe();
  const results: PaymentResult[] = [];
  const renderer = await mount(sheet(new HesabeSession(hex), results));
  expect(openPage(renderer).source.uri).toContain(hex);

  // An app that writes `session={data ? new HesabeSession(data) : null}` renders.
  await update(renderer, sheet(new HesabeSession(hex), results));
  await update(renderer, sheet(new HesabeSession(hex), results));
  await wait(1500);
  expect(hesabe.count('checkout-details')).toBe(1);
  expect(results).toEqual([]);
  expect(page(renderer)).toBeDefined();

  await cancel(renderer);
  expect(kinds(results)).toEqual(['canceled']);

  // The prop still holds the session: it was presented, and is not presented again.
  await update(renderer, sheet(new HesabeSession(hex), results));
  await wait(1500);
  expect(hesabe.count('checkout-details')).toBe(1);
  expect(results).toHaveLength(1);
});

test('a second session is ignored while one is being presented', async () => {
  const hesabe = fakeHesabe();
  const results: PaymentResult[] = [];
  const renderer = await mount(sheet(new HesabeSession(hex), results));

  await update(renderer, sheet(new HesabeSession(otherHex), results));
  await wait(1500);
  expect(hesabe.count('checkout-details')).toBe(1);
  expect(results).toEqual([]);
  expect(openPage(renderer).source.uri).toContain(hex);

  await cancel(renderer);
  expect(kinds(results)).toEqual(['canceled']);
});

// MARK: - A page that fails

test('a first page that fails with no transaction is notStarted', async () => {
  const hesabe = fakeHesabe();
  const results: PaymentResult[] = [];
  const renderer = await mount(sheet(new HesabeSession(hex), results));
  expect(await pendingTokens()).toEqual([token]);

  failLoad(renderer);
  await wait(1500);
  const result = results[0];
  if (result?.kind !== 'notStarted') throw new Error(result?.kind);
  expect(result.error.message).toContain('ERR_INTERNET_DISCONNECTED');
  // Nothing was on screen to pay with: Hesabe is asked once, and the token is dropped.
  expect(hesabe.count('transaction/enquire')).toBe(1);
  expect(await pendingTokens()).toEqual([]);
});

test('a page that fails after the first page was shown is settled as a return', async () => {
  const hesabe = fakeHesabe();
  const results: PaymentResult[] = [];
  const renderer = await mount(sheet(new HesabeSession(hex), results));
  await load(renderer, 'https://www.kpaytest.com.kw/kpg/paymentpage.htm');

  // The customer may have submitted the page before the connection dropped.
  failLoad(renderer);
  await wait(9_000);
  expect(results).toEqual([]);
  expect(hesabe.count('transaction/enquire')).toBe(4);
  // The last lookup, the outcome on screen for a moment, and the sheet closing.
  await wait(5_000);

  const result = results[0];
  if (result?.kind !== 'unconfirmed') throw new Error(result?.kind);
  expect(result.error.equals(HesabeError.noTransaction())).toBe(true);
  expect(hesabe.count('transaction/enquire')).toBe(5);
  // Kept for `recoverPayments()`.
  expect(await pendingTokens()).toEqual([token]);
});

test('a payment made before the page failed is found and reported', async () => {
  const hesabe = fakeHesabe();
  hesabe.lookups = [notFound, notFound, paid];
  const results: PaymentResult[] = [];
  const renderer = await mount(sheet(new HesabeSession(hex), results));
  await load(renderer, 'https://www.kpaytest.com.kw/kpg/paymentpage.htm');

  failLoad(renderer);
  await wait(6_000);
  expect(kinds(results)).toEqual(['paid']);
  expect(hesabe.count('transaction/enquire')).toBe(3);
  expect(await pendingTokens()).toEqual([]);
});

test('Cancel with no transaction is canceled, asked about once', async () => {
  const hesabe = fakeHesabe();
  const results: PaymentResult[] = [];
  const renderer = await mount(sheet(new HesabeSession(hex), results));
  await load(renderer, 'https://www.kpaytest.com.kw/kpg/paymentpage.htm');

  await cancel(renderer);
  expect(kinds(results)).toEqual(['canceled']);
  expect(hesabe.count('transaction/enquire')).toBe(1);
  expect(await pendingTokens()).toEqual([]);
});

// MARK: - A first page that never finishes

test('on iOS a first page that does not finish loading ends after 60 seconds', async () => {
  const hesabe = fakeHesabe();
  const results: PaymentResult[] = [];
  const renderer = await mount(sheet(new HesabeSession(hex), results));

  // WebKit commits the page and the load then stalls: no event says so.
  await wait(59_000);
  expect(results).toEqual([]);
  expect(texts(renderer)).toContain('Opening the payment page…');

  await wait(2_500);
  const result = results[0];
  if (result?.kind !== 'notStarted') throw new Error(result?.kind);
  expect(result.error.kind).toBe('connection');
  expect(result.error.message).toContain('did not finish loading');
  expect(hesabe.count('transaction/enquire')).toBe(1);
  expect(webViewCalls).toContain('stopLoading');
  expect(await pendingTokens()).toEqual([]);
});

test('a page that finished loading is not ended by the timer', async () => {
  fakeHesabe();
  const results: PaymentResult[] = [];
  const renderer = await mount(sheet(new HesabeSession(hex), results));
  await wait(50_000);
  await load(renderer, 'https://www.kpaytest.com.kw/kpg/paymentpage.htm');

  // A customer who takes their time on KNET's page.
  await wait(300_000);
  expect(results).toEqual([]);
  expect(page(renderer)).toBeDefined();

  await cancel(renderer);
  expect(kinds(results)).toEqual(['canceled']);
});

test('on Android the web view reports every failed load, and no timer runs', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  fakeHesabe();
  const results: PaymentResult[] = [];
  const renderer = await mount(sheet(new HesabeSession(hex), results));

  await wait(300_000);
  expect(results).toEqual([]);
  expect(page(renderer)).toBeDefined();

  await cancel(renderer);
  expect(kinds(results)).toEqual(['canceled']);
});
