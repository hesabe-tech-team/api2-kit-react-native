import { act } from 'react-test-renderer';

import { HesabePendingPayments, HesabeSession, type PaymentResult } from '../src/core';
import { HesabeCheckoutSheet } from '../src/ui/HesabeCheckoutSheet';
import { SheetBar } from '../src/ui/SheetBar';
import {
  configuration,
  fakeHesabe,
  mount,
  openPage,
  page,
  token,
  update,
  wait,
  withTestClock,
} from './render';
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

afterEach(async () => {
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
