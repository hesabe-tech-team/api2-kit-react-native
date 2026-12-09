import {
  HesabeTransaction,
  PaymentMethod,
  type HesabeSavedCard,
  type PaymentResult,
} from '@hesabe-pay/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { Config } from './Config';
import { NOT_FOUND, type Charge, type Confirmation, type Order } from './SandboxMerchantServer';

/** The SDK's seven results, as a value that can be stored. */
export type Outcome = PaymentResult['kind'];

/** How the payment was started. */
export type Flow =
  /** The checkout sheet. No methods is the Indirect Method: Hesabe's own page. */
  | { readonly kind: 'checkout'; readonly methods: readonly PaymentMethod[] }
  | { readonly kind: 'applePay' }
  /** A session with amount `0.000`, which saves a card and charges nothing. */
  | { readonly kind: 'addCard' }
  /** The server charged a saved card: no page, and no SDK. */
  | { readonly kind: 'savedCard'; readonly name: string }
  /** Settled by `recoverPayments()` at launch. */
  | { readonly kind: 'recovered' };

export const Flow = {
  /** The methods the checkout sheet is asked for. */
  methods(flow: Flow): readonly PaymentMethod[] {
    return flow.kind === 'checkout' ? flow.methods : [];
  },

  title(flow: Flow): string {
    switch (flow.kind) {
      case 'checkout':
        if (flow.methods.length === 0) return 'Indirect Method';
        if (flow.methods.length > 1) return 'Choose a method';
        return flow.methods[0] === PaymentMethod.knet ? 'KNET' : 'Card';
      case 'applePay':
        return 'Apple Pay';
      case 'addCard':
        return 'Add a card';
      case 'savedCard':
        return 'Saved card';
      case 'recovered':
        return 'Recovered at launch';
    }
  },

  /** True when both started a payment the same way. */
  same(a: Flow, b: Flow): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
  },
} as const;

/**
 * One result as the demo shows and keeps it: what the SDK reported, what the server
 * found when it asked Hesabe itself, and everything Hesabe said about the payment.
 */
export interface PaymentRecord {
  readonly id: string;
  /** When the demo learned the result, in milliseconds since 1970. */
  readonly date: number;
  readonly flow: Flow;
  readonly outcome: Outcome;
  /** Why, in the SDK's or the server's words, when there is something to explain. */
  readonly message?: string | undefined;
  /** Hesabe's token for the session. A later check asks Hesabe by it. */
  readonly token?: string | undefined;
  readonly reference?: string | undefined;
  /** With three decimals, as Hesabe or the server wrote it. */
  readonly amount?: string | undefined;
  /**
   * Hesabe's record as the SDK read it. `undefined` when Hesabe has none, and for a
   * saved-card charge, which the SDK takes no part in.
   */
  readonly transaction?: HesabeTransaction | undefined;
  /** What the server found when it asked Hesabe itself. */
  readonly confirmation?: Confirmation | undefined;
  /** Why the server could not be asked. */
  readonly confirmationError?: string | undefined;
  /** Hesabe's answer to the server's saved-card charge. */
  readonly charge?: Charge | undefined;
}

function newID(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// MARK: - From a result

/**
 * A result of the checkout sheet, the Apple Pay button or `recoverPayments()`.
 *
 * @param order the session the payment ran on. It names the payment when Hesabe has
 *   no transaction to name it by.
 */
export function recordOfResult(result: PaymentResult, flow: Flow, order?: Order): PaymentRecord {
  return applied(
    {
      id: newID(),
      date: Date.now(),
      flow,
      outcome: 'canceled',
      token: order?.token,
      reference: order?.reference,
      amount: order?.amount,
    },
    result,
  );
}

/**
 * The server's answer to charging a saved card. It is Hesabe's own answer to the
 * server, so there is nothing further to confirm.
 */
export function recordOfCharge(charge: Charge, card: HesabeSavedCard): PaymentRecord {
  return {
    id: newID(),
    date: Date.now(),
    flow: { kind: 'savedCard', name: card.displayName },
    outcome: charge.paid ? 'paid' : 'failed',
    message: charge.message,
    token: charge.token,
    reference: charge.reference,
    amount: charge.amount,
    charge,
  };
}

/**
 * A saved-card charge whose answer never arrived. The request may have reached
 * Hesabe before the answer was lost, so it is never reported as not paid.
 */
export function recordOfUnansweredCharge(card: HesabeSavedCard, error: unknown): PaymentRecord {
  const reason = error instanceof Error ? error.message : String(error);
  return {
    id: newID(),
    date: Date.now(),
    flow: { kind: 'savedCard', name: card.displayName },
    outcome: 'unconfirmed',
    message: `${reason} The card may have been charged. Check before paying again.`,
  };
}

/** The record with what the SDK now says about the same payment. */
export function applied(record: PaymentRecord, result: PaymentResult): PaymentRecord {
  switch (result.kind) {
    case 'paid':
    case 'cardSaved':
    case 'failed':
    case 'pending': {
      const { transaction } = result;
      return {
        ...record,
        outcome: result.kind,
        transaction,
        message: undefined,
        token: transaction.token ?? record.token,
        reference: transaction.orderReference ?? record.reference,
        amount: transaction.amount ?? record.amount,
      };
    }
    case 'canceled':
      return { ...record, outcome: 'canceled', message: undefined };
    case 'unconfirmed':
    case 'notStarted':
      return { ...record, outcome: result.kind, message: result.error.message };
  }
}

// MARK: - Method

/**
 * The method the payment was made with, when the demo can tell. Its logo is shown
 * beside the result.
 */
export function methodOf(record: PaymentRecord): PaymentMethod | undefined {
  const { flow } = record;
  if (flow.kind === 'checkout' && flow.methods.length === 1) return flow.methods[0];
  if (flow.kind === 'applePay') return Config.applePayMethod;
  if (flow.kind === 'addCard' || flow.kind === 'savedCard') return PaymentMethod.card;

  // The customer chose in the list or on Hesabe's page. Hesabe's name for the
  // gateway says which: `KNET`, and `MPGS` or `CYBS` for a card (sandbox,
  // November 2026).
  switch (record.transaction?.paymentType?.toUpperCase()) {
    case 'KNET':
      return PaymentMethod.knet;
    case 'MPGS':
    case 'CYBS':
      return PaymentMethod.card;
    default:
      return undefined;
  }
}

// MARK: - Verification

/** What the SDK learned from Hesabe on the device, in one line. */
export function sdkReport(record: PaymentRecord): string {
  if (record.flow.kind === 'savedCard') return 'Not involved. Your server charged the card.';
  switch (record.outcome) {
    case 'paid':
    case 'cardSaved':
    case 'failed':
    case 'pending':
      return record.transaction?.status ?? 'No status';
    case 'canceled':
      return 'No transaction at Hesabe';
    case 'unconfirmed':
      return 'Could not ask Hesabe';
    case 'notStarted':
      return 'The payment never started';
  }
}

/** What the server learned by asking Hesabe itself. `undefined` until it has answered. */
export function serverReport(record: PaymentRecord): string | undefined {
  return record.charge?.status ?? record.confirmation?.status ?? record.confirmationError;
}

/**
 * Whether the SDK and the server say the same thing, and what that means for the
 * order.
 */
export interface Verdict {
  /** `undefined` when there are not two answers to compare. */
  readonly agrees: boolean | undefined;
  readonly text: string;
}

export function verdictOf(record: PaymentRecord): Verdict {
  const { charge, confirmation } = record;
  if (charge) {
    const consequence = charge.paid ? 'The order can be released.' : 'Nothing was charged.';
    return { agrees: undefined, text: `Hesabe answered your server directly. ${consequence}` };
  }
  if (!confirmation) {
    return {
      agrees: undefined,
      text: 'Your server has not confirmed this payment. Do not release the order.',
    };
  }
  const consequence = confirmation.paid
    ? 'The order can be released.'
    : 'There is nothing to release.';
  const status = sdkStatus(record);
  if (status === undefined) {
    return { agrees: undefined, text: `Only your server's answer counts here. ${consequence}` };
  }
  return status.toUpperCase() === confirmation.status.toUpperCase()
    ? { agrees: true, text: `They agree. ${consequence}` }
    : { agrees: false, text: `They disagree. Act on your server's answer. ${consequence}` };
}

/**
 * Hesabe's status word as the SDK read it, in the server's terms. `undefined` when
 * the SDK has nothing to compare.
 */
function sdkStatus(record: PaymentRecord): string | undefined {
  switch (record.outcome) {
    case 'paid':
    case 'cardSaved':
    case 'failed':
    case 'pending':
      return record.transaction?.status;
    case 'canceled':
      return NOT_FOUND;
    case 'unconfirmed':
    case 'notStarted':
      return undefined;
  }
}

// MARK: - History

const storageKey = 'com.hesabe.demo.paymentHistory';

/** Enough for a demo. Each record holds Hesabe's answers in full. */
const limit = 50;

/**
 * Every result the demo has shown, newest first, kept on the device so an earlier one
 * can be reopened.
 */
export const PaymentHistory = {
  limit,

  async load(): Promise<PaymentRecord[]> {
    try {
      const stored: unknown = JSON.parse((await AsyncStorage.getItem(storageKey)) ?? '[]');
      return Array.isArray(stored) ? (stored as StoredRecord[]).map(revived) : [];
    } catch {
      return [];
    }
  },

  async save(records: readonly PaymentRecord[]): Promise<void> {
    try {
      // A transaction writes itself as Hesabe's own record.
      await AsyncStorage.setItem(storageKey, JSON.stringify(records));
    } catch {
      // The history is a convenience of the demo. A result is still shown.
    }
  },
} as const;

/** A record as `JSON.parse` returns it: each transaction is Hesabe's plain record again. */
type StoredRecord = Omit<PaymentRecord, 'transaction' | 'confirmation'> & {
  transaction?: unknown;
  confirmation?: (Omit<Confirmation, 'transaction'> & { transaction?: unknown }) | undefined;
};

function revived(stored: StoredRecord): PaymentRecord {
  return {
    ...stored,
    transaction: HesabeTransaction.fromJSON(stored.transaction),
    confirmation: stored.confirmation && {
      ...stored.confirmation,
      transaction: HesabeTransaction.fromJSON(stored.confirmation.transaction),
    },
  };
}
