import { HesabePendingPayments, PendingPayment, type HesabeStore } from '../src/core';
import { trackPendingPayment } from '../src/core/HesabePendingPayments';
import { memoryStore } from './support';

// The list of payments in flight is what `recoverPayments()` has to go on. These tests
// are about not losing an entry of it.

const KEY = 'com.hesabe.sdk.pendingPayments';

const tokens = async (store: HesabeStore) =>
  (await HesabePendingPayments.all(store)).map((payment) => payment.token);

/** A store over `inner` whose reads fail while `isBroken` is set, and which counts writes. */
function flakyStore(inner: HesabeStore) {
  const state = { isBroken: false, writes: 0 };
  const store: HesabeStore = {
    getItem: (key) =>
      state.isBroken ? Promise.reject(new Error('the store is busy')) : inner.getItem(key),
    setItem: (key, value) => {
      state.writes += 1;
      return inner.setItem(key, value);
    },
  };
  return { store, state };
}

/** A store that answers after a few milliseconds, as a store on disk does. */
function slowStore(inner: HesabeStore): HesabeStore {
  const wait = (milliseconds: number) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, milliseconds);
    });
  return {
    getItem: async (key) => {
      await wait(3);
      return inner.getItem(key);
    },
    setItem: async (key, value) => {
      await wait(1);
      await inner.setItem(key, value);
    },
  };
}

test('a store that cannot be read is not written over', async () => {
  const { store, state } = flakyStore(memoryStore());
  await trackPendingPayment(new PendingPayment('a1', 'sandbox', new Date(1)), store);
  await trackPendingPayment(new PendingPayment('b2', 'sandbox', new Date(2)), store);
  expect(state.writes).toBe(2);

  state.isBroken = true;
  await HesabePendingPayments.resolve('a1', store);
  await HesabePendingPayments.prune(undefined, store);
  await trackPendingPayment(new PendingPayment('c3', 'sandbox'), store);
  expect(await tokens(store)).toEqual([]);
  expect(state.writes).toBe(2);

  // Once the store answers again, the payments it held are all still there.
  state.isBroken = false;
  expect(await tokens(store)).toEqual(['a1', 'b2']);
});

test('changes that overlap lose no payment', async () => {
  const store = slowStore(memoryStore());
  await Promise.all([
    trackPendingPayment(new PendingPayment('a1', 'sandbox', new Date(1)), store),
    trackPendingPayment(new PendingPayment('b2', 'sandbox', new Date(2)), store),
    HesabePendingPayments.resolve('a1', store),
    trackPendingPayment(new PendingPayment('c3', 'production', new Date(3)), store),
    HesabePendingPayments.resolve('never-tracked', store),
    trackPendingPayment(new PendingPayment('d4', 'sandbox', new Date(4)), store),
    HesabePendingPayments.resolve('c3', store),
  ]);
  expect(await tokens(store)).toEqual(['b2', 'd4']);
});

test('nothing is written when nothing changes', async () => {
  const { store, state } = flakyStore(memoryStore());
  await trackPendingPayment(new PendingPayment('a1', 'sandbox'), store);
  await trackPendingPayment(new PendingPayment('a1', 'sandbox'), store);
  await HesabePendingPayments.resolve('b2', store);
  await HesabePendingPayments.prune(undefined, store);
  expect(state.writes).toBe(1);
});

test('an entry that cannot be read does not take the others with it', async () => {
  const store = memoryStore();
  await store.setItem(
    KEY,
    JSON.stringify([
      { token: 'a1', environment: 'sandbox', startedAt: 1 },
      { token: 'x9', environment: 'staging', startedAt: 2 },
      'not a payment',
      { token: 'b2', environment: 'production', startedAt: 3 },
    ]),
  );
  expect(await tokens(store)).toEqual(['a1', 'b2']);

  await store.setItem(KEY, 'not json');
  expect(await tokens(store)).toEqual([]);
  await trackPendingPayment(new PendingPayment('c3', 'sandbox'), store);
  expect(await tokens(store)).toEqual(['c3']);
});
