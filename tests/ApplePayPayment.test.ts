import {
  HesabeClient,
  HesabeError,
  HesabePendingPayments,
  type HesabeStore,
  type PaymentResult,
} from '../src/core';
import { ApplePayPayment, RETURN_TIMEOUT } from '../src/ui/applePayPayment';
import { client, fixture, memoryStore, type Answer } from './support';

// The Apple Pay button's payment, apart from its view: what is reported, how often, and
// what happens when the button leaves the screen while Hesabe is being asked.

const token = '84221700000000000000000000001';
const paid: Answer = [200, fixture('enquiry-paid')];
const notFound: Answer = [404, fixture('enquiry-not-found')];

/** A payment over `answers`, with what it reported and what it told the button. */
function payment(answers: readonly Answer[], hesabe: HesabeClient = client(answers)) {
  const store = memoryStore();
  const results: PaymentResult[] = [];
  const told = { done: 0 };
  const paying = new ApplePayPayment(
    token,
    hesabe,
    (result) => results.push(result),
    () => {
      told.done += 1;
    },
    store,
  );
  return { paying, store, results, told };
}

const pendingTokens = async (store: HesabeStore) =>
  (await HesabePendingPayments.all(store)).map((one) => one.token);

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

test('a return reports the payment once', async () => {
  const { paying, store, results, told } = payment([paid]);
  paying.processing();
  await jest.advanceTimersByTimeAsync(0);
  expect(await pendingTokens(store)).toEqual([token]);

  await paying.ended();
  expect(results.map((result) => result.kind)).toEqual(['paid']);
  expect(told.done).toBe(1);
  expect(await pendingTokens(store)).toEqual([]);

  // The timer that was waiting for the return, and a second return, change nothing.
  await jest.advanceTimersByTimeAsync(RETURN_TIMEOUT);
  await paying.ended();
  paying.processing();
  await jest.advanceTimersByTimeAsync(RETURN_TIMEOUT);
  expect(results).toHaveLength(1);
  expect(told.done).toBe(1);
});

test('with no return, Hesabe is asked after 45 seconds', async () => {
  const { paying, results } = payment([paid]);
  paying.processing();
  await jest.advanceTimersByTimeAsync(RETURN_TIMEOUT - 1);
  expect(results).toHaveLength(0);

  await jest.advanceTimersByTimeAsync(1);
  expect(results.map((result) => result.kind)).toEqual(['paid']);
});

test('a payment being charged is reported after the button has gone', async () => {
  const { paying, store, results, told } = payment([paid]);
  paying.processing();
  paying.detach();

  await jest.advanceTimersByTimeAsync(RETURN_TIMEOUT);
  expect(results.map((result) => result.kind)).toEqual(['paid']);
  expect(told.done).toBe(0);
  expect(await pendingTokens(store)).toEqual([]);
});

test('a button that goes during the lookups loses no result', async () => {
  let answer: (response: { status: number; body: string }) => void = () => {};
  const hesabe = new HesabeClient('sandbox', {
    transport: () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
    pause: () => Promise.resolve(),
  });
  const { paying, store, results, told } = payment([], hesabe);
  paying.processing();
  const settling = paying.ended();
  await jest.advanceTimersByTimeAsync(0);
  expect(results).toHaveLength(0);

  paying.detach();
  answer({ status: 200, body: fixture('enquiry-paid') });
  await settling;
  expect(results.map((result) => result.kind)).toEqual(['paid']);
  expect(told.done).toBe(0);
  expect(await pendingTokens(store)).toEqual([]);
});

test('a payment Hesabe cannot confirm keeps its token for recoverPayments', async () => {
  const { paying, store, results, told } = payment([notFound]);
  paying.processing();
  await paying.ended();

  const result = results[0];
  if (result?.kind !== 'unconfirmed') throw new Error(result?.kind);
  expect(result.error.equals(HesabeError.noTransaction())).toBe(true);
  expect(told.done).toBe(1);
  expect(await pendingTokens(store)).toEqual([token]);
});

test('a page lost before the sheet handed over still asks Hesabe', async () => {
  const { paying, results } = payment([paid]);
  await paying.ended();
  expect(results.map((result) => result.kind)).toEqual(['paid']);
});

test('the button is told again once it is back on screen', async () => {
  const { paying, results, told } = payment([paid]);
  paying.processing();
  paying.detach();
  paying.attach();
  await paying.ended();
  expect(results).toHaveLength(1);
  expect(told.done).toBe(1);
});
