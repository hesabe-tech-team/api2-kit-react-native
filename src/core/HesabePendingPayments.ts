import AsyncStorage from '@react-native-async-storage/async-storage';

import type { HesabeEnvironment } from './HesabeEnvironment';
import { isJSONObject } from './JSONValue';

/**
 * Where pending payments are kept: the two calls of `AsyncStorage` the SDK uses. Pass
 * another store with the same two calls to keep them somewhere else.
 */
export interface HesabeStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

/** A payment that was started on this device and whose end the app never saw. */
export class PendingPayment {
  readonly token: string;
  readonly environment: HesabeEnvironment;
  readonly startedAt: Date;

  constructor(token: string, environment: HesabeEnvironment, startedAt: Date = new Date()) {
    this.token = token;
    this.environment = environment;
    this.startedAt = startedAt;
  }
}

const STORAGE_KEY = 'com.hesabe.sdk.pendingPayments';
const ONE_WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * The session tokens of payments in flight, kept across launches.
 *
 * Hesabe has no idempotency keys, and a customer can pay in a banking app and never
 * come back. So a token is written here before the payment page opens and removed
 * only when Hesabe reports the payment paid, failed or never attempted. What is left
 * is settled by `HesabeClient.recoverPayments()` at the next launch.
 */
export const HesabePendingPayments = {
  /** Payments still waiting for an outcome, oldest first. */
  all(store: HesabeStore = AsyncStorage): Promise<PendingPayment[]> {
    return exclusive(() => read(store));
  },

  /** Forgets a payment whose outcome is known. */
  resolve(token: string, store: HesabeStore = AsyncStorage): Promise<void> {
    return exclusive(async () => {
      const pending = await read(store);
      await write(
        pending.filter((payment) => payment.token !== token),
        store,
      );
    });
  },

  /**
   * Drops payments older than `age` milliseconds, a week by default: a session does
   * not stay payable for ever.
   */
  prune(age: number = ONE_WEEK, store: HesabeStore = AsyncStorage): Promise<void> {
    return exclusive(async () => {
      const cutoff = Date.now() - age;
      const pending = await read(store);
      await write(
        pending.filter((payment) => payment.startedAt.getTime() > cutoff),
        store,
      );
    });
  },
} as const;

/** Remembers a payment that is about to open. The checkout sheet calls it. */
export function trackPendingPayment(
  payment: PendingPayment,
  store: HesabeStore = AsyncStorage,
): Promise<void> {
  return exclusive(async () => {
    const pending = await read(store);
    if (pending.some((known) => known.token === payment.token)) return;
    await write([...pending, payment], store);
  });
}

// AsyncStorage answers later, so a read and the write that follows it are two steps.
// Each change waits for the one before it: a payment tracked while the launch-time
// recovery is still writing is then never lost.
let queue: Promise<unknown> = Promise.resolve();

function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work);
  queue = run.catch(() => undefined);
  return run;
}

async function read(store: HesabeStore): Promise<PendingPayment[]> {
  let stored: unknown;
  try {
    const text = await store.getItem(STORAGE_KEY);
    stored = text === null ? [] : JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];

  const pending: PendingPayment[] = [];
  for (const entry of stored as unknown[]) {
    if (!isJSONObject(entry)) return [];
    const { token, environment, startedAt } = entry;
    if (
      typeof token !== 'string' ||
      (environment !== 'sandbox' && environment !== 'production') ||
      typeof startedAt !== 'number'
    ) {
      return [];
    }
    pending.push(new PendingPayment(token, environment, new Date(startedAt)));
  }
  return pending.sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
}

async function write(pending: readonly PendingPayment[], store: HesabeStore): Promise<void> {
  const stored = pending.map((payment) => ({
    token: payment.token,
    environment: payment.environment,
    startedAt: payment.startedAt.getTime(),
  }));
  try {
    await store.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // A store that cannot be written must not stop a payment. The payment is then not
    // found again at the next launch, and the app's server still knows its outcome.
  }
}
