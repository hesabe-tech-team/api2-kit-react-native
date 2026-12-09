import { act } from 'react-test-renderer';

import { HesabePendingPayments, HesabeSession, type PaymentResult } from '../src/core';
import { ApplePayWebButton, type ApplePayButtonEvent } from '../src/ui/ApplePayWebButton';
import { HesabeApplePayButton } from '../src/ui/HesabeApplePayButton';
import {
  configuration,
  fakeHesabe,
  mount,
  paid,
  texts,
  token,
  update,
  withTestClock,
  wait,
} from './render';
import { WebView } from './stubs/WebView';
import { fixture, hex } from './support';

// The Apple Pay button as a component, with a stand-in for its web view. The test
// plays the hosted page by raising the events the page's navigations stand for.

withTestClock();

type Renderer = Awaited<ReturnType<typeof mount>>;

function raise(renderer: Renderer, event: ApplePayButtonEvent): void {
  const button = renderer.root.findByType(ApplePayWebButton);
  act(() => {
    (button.props as { onEvent: (event: ApplePayButtonEvent) => void }).onEvent(event);
  });
}

const pendingTokens = async () => (await HesabePendingPayments.all()).map((one) => one.token);

afterEach(async () => {
  await HesabePendingPayments.resolve(token);
});

test('a payment is reported once and the button is done', async () => {
  const hesabe = fakeHesabe();
  hesabe.lookups = [paid];
  const results: PaymentResult[] = [];
  const renderer = await mount(
    <HesabeApplePayButton
      session={new HesabeSession(hex)}
      configuration={configuration}
      onResult={(result) => results.push(result)}
    />,
  );
  expect(hesabe.count('checkout-details')).toBe(1);

  raise(renderer, { kind: 'ready' });
  raise(renderer, { kind: 'processing' });
  await wait();
  expect(texts(renderer)).toContain('Processing');
  expect(await pendingTokens()).toEqual([token]);

  raise(renderer, { kind: 'returned' });
  await wait();
  expect(results.map((result) => result.kind)).toEqual(['paid']);
  expect(texts(renderer)).not.toContain('Processing');
  expect(await pendingTokens()).toEqual([]);
});

test('a button unmounted while Hesabe charges still reports the payment', async () => {
  const hesabe = fakeHesabe();
  hesabe.lookups = [paid];
  const results: PaymentResult[] = [];
  const renderer = await mount(
    <HesabeApplePayButton
      session={new HesabeSession(hex)}
      configuration={configuration}
      onResult={(result) => results.push(result)}
    />,
  );
  raise(renderer, { kind: 'ready' });
  raise(renderer, { kind: 'processing' });
  await wait();

  // The screen is popped. Hesabe never redirects, so the 45 seconds run out.
  act(() => {
    renderer.unmount();
  });
  await wait(44_000);
  expect(results).toHaveLength(0);

  await wait(1_000);
  expect(results.map((result) => result.kind)).toEqual(['paid']);
  expect(await pendingTokens()).toEqual([]);
});

test('a button unmounted during the lookups still reports the payment', async () => {
  const hesabe = fakeHesabe();
  // Hesabe records the payment a few seconds after the return.
  hesabe.lookups = [[404, '{}'], [404, '{}'], paid];
  const results: PaymentResult[] = [];
  const renderer = await mount(
    <HesabeApplePayButton
      session={new HesabeSession(hex)}
      configuration={configuration}
      onResult={(result) => results.push(result)}
    />,
  );
  raise(renderer, { kind: 'ready' });
  raise(renderer, { kind: 'processing' });
  raise(renderer, { kind: 'returned' });
  await wait(500);
  expect(hesabe.count('transaction/enquire')).toBe(1);

  act(() => {
    renderer.unmount();
  });
  await wait(10_000);
  expect(results.map((result) => result.kind)).toEqual(['paid']);
  expect(await pendingTokens()).toEqual([]);
});

test('the result goes to the callback of the latest render', async () => {
  const hesabe = fakeHesabe();
  hesabe.lookups = [paid];
  const first: PaymentResult[] = [];
  const latest: PaymentResult[] = [];
  const session = new HesabeSession(hex);
  const renderer = await mount(
    <HesabeApplePayButton
      session={session}
      configuration={configuration}
      onResult={(result) => first.push(result)}
    />,
  );
  raise(renderer, { kind: 'ready' });
  raise(renderer, { kind: 'processing' });
  act(() => {
    renderer.update(
      <HesabeApplePayButton
        session={session}
        configuration={configuration}
        onResult={(result) => latest.push(result)}
      />,
    );
  });
  raise(renderer, { kind: 'returned' });
  await wait();
  expect(first).toHaveLength(0);
  expect(latest.map((result) => result.kind)).toEqual(['paid']);
});

test('a new object for the same session reads nothing again', async () => {
  const hesabe = fakeHesabe();
  hesabe.lookups = [paid];
  const results: PaymentResult[] = [];
  const button = () => (
    <HesabeApplePayButton
      session={new HesabeSession(hex)}
      configuration={configuration}
      onResult={(result) => results.push(result)}
    />
  );
  const renderer = await mount(button());
  raise(renderer, { kind: 'ready' });
  raise(renderer, { kind: 'processing' });
  await wait();

  // Hesabe refuses a session that is being paid, so a second read would say "Try again".
  hesabe.details = [200, fixture('checkout-details-rejected')];
  await update(renderer, button());
  await update(renderer, button());
  expect(hesabe.count('checkout-details')).toBe(1);
  expect(texts(renderer)).toContain('Processing');

  raise(renderer, { kind: 'returned' });
  await wait();
  expect(results.map((result) => result.kind)).toEqual(['paid']);
});

test('a prop that changes while Hesabe charges loads nothing again', async () => {
  const hesabe = fakeHesabe();
  hesabe.lookups = [paid];
  const results: PaymentResult[] = [];
  const session = new HesabeSession(hex);
  const button = (buttonType: 'buy' | 'check-out') => (
    <HesabeApplePayButton
      session={session}
      configuration={configuration}
      buttonType={buttonType}
      onResult={(result) => results.push(result)}
    />
  );
  const renderer = await mount(button('buy'));
  raise(renderer, { kind: 'ready' });

  // Before the payment, the button follows its props.
  await update(renderer, button('check-out'));
  expect(hesabe.count('checkout-details')).toBe(2);
  const address = renderer.root.findByType(ApplePayWebButton).props as { pageURL: string };
  // The fragment is percent-encoded down to letters and digits.
  expect(address.pageURL).toContain('check%2Dout');

  raise(renderer, { kind: 'processing' });
  await wait();
  hesabe.details = [200, fixture('checkout-details-rejected')];
  await update(renderer, button('buy'));
  expect(hesabe.count('checkout-details')).toBe(2);
  const during = renderer.root.findByType(ApplePayWebButton).props as { pageURL: string };
  expect(during.pageURL).toBe(address.pageURL);
  expect(texts(renderer)).toContain('Processing');
});

test("the button's page refuses a new window and is given no script", async () => {
  fakeHesabe();
  const renderer = await mount(
    <HesabeApplePayButton
      session={new HesabeSession(hex)}
      configuration={configuration}
      onResult={() => undefined}
    />,
  );
  const props = renderer.root.findByType(WebView).props;

  // With a handler set, the library opens no window, and this handler does nothing.
  expect(typeof props['onOpenWindow']).toBe('function');
  // WebKit switches Apple Pay off in a web view the app has injected script into.
  expect(props['enableApplePay']).toBe(true);
  for (const name of [
    'onMessage',
    'injectedJavaScript',
    'injectedJavaScriptBeforeContentLoaded',
    'injectedJavaScriptObject',
  ]) {
    expect(props[name]).toBeUndefined();
  }
});
