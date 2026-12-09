import { readAmount } from './amount';
import type { HesabeError } from './HesabeError';
import { isJSONObject, prettyPrinted, type JSONObject } from './JSONValue';

/**
 * A payment as Hesabe recorded it. Read from `api/transaction/enquire/<token>`.
 *
 * `JSON.stringify` writes it back as Hesabe's own record and `fromJSON` reads that
 * again, so an app can store a result and read it again unchanged.
 */
export class HesabeTransaction {
  /**
   * Hesabe's status word. Observed so far: `SUCCESSFUL`, `FAILED` (a declined card,
   * an abandoned 3-D Secure) and `AUTHORIZED` (a card saved without a charge).
   */
  readonly status: string;
  readonly token: string | undefined;
  /** The amount charged, with three decimals, as Hesabe writes it. */
  readonly amount: string | undefined;
  /** The order reference your server sent as `orderReferenceNumber`. */
  readonly orderReference: string | undefined;
  readonly paymentID: string | undefined;
  readonly transactionID: string | undefined;
  /** The gateway's track id for the attempt. */
  readonly trackID: string | undefined;
  /** The gateway terminal that took the payment. */
  readonly terminal: string | undefined;
  /**
   * The authorisation code the bank gave the payment, when Hesabe reports one:
   * `B00400` for a KNET payment (sandbox, November 2026).
   */
  readonly authCode: string | undefined;
  /** Hesabe's name for the method used, for example `KNET`. */
  readonly paymentType: string | undefined;
  /**
   * The card scheme, when Hesabe reports one. The sandbox writes `-NA-` for KNET and
   * for MPGS, which is read as `undefined` (November 2026).
   */
  readonly cardType: string | undefined;
  /** The card number as Hesabe masks it, when Hesabe reports one. */
  readonly maskedCard: string | undefined;
  /** Kuwait time (UTC+3) with no zone, as Hesabe writes it. */
  readonly datetime: string | undefined;

  /** Hesabe's whole record of the attempt, every field as sent. */
  private readonly record: JSONObject;

  private constructor(status: string, record: JSONObject) {
    this.status = status;
    this.token = text(record, 'token');
    this.amount = text(record, 'amount');
    this.orderReference = text(record, 'reference_number');
    this.paymentID = text(record, 'PaymentID');
    this.transactionID = text(record, 'TransactionID');
    this.trackID = text(record, 'TrackID');
    this.terminal = text(record, 'Terminal');
    this.authCode = text(record, 'auth_code');
    this.paymentType = text(record, 'payment_type');
    this.cardType = unlessNotApplicable(text(record, 'customerCardType'));
    this.maskedCard = unlessNotApplicable(text(record, 'customerCard'));
    this.datetime = text(record, 'datetime');
    this.record = record;
  }

  /**
   * Hesabe's whole record as indented JSON, for a developer to read. It holds the
   * customer's name, email and mobile number as your server sent them to Hesabe:
   * keep it out of logs and off the screens your customers see.
   *
   * A whole number too large for a JavaScript number shows as its own digits in
   * quotes: it is never rounded.
   */
  get rawJSON(): string {
    return prettyPrinted(this.record);
  }

  /** True only when Hesabe says the money moved. */
  get isPaid(): boolean {
    return this.status.toUpperCase() === 'SUCCESSFUL';
  }

  /**
   * True for a card verification that went through: the card is authenticated and
   * stored, and nothing was charged. Hesabe records it as `AUTHORIZED` with amount
   * `0.000` (sandbox, November 2026).
   */
  get isCardSaved(): boolean {
    if (this.status.toUpperCase() !== 'AUTHORIZED' || this.amount === undefined) return false;
    return readAmount(this.amount)?.isZero === true;
  }

  /** True when Hesabe recorded the attempt as over without a payment. */
  get isFailed(): boolean {
    return ['FAILED', 'CANCELLED', 'CANCELED', 'DECLINED'].includes(this.status.toUpperCase());
  }

  /**
   * Reads one record of Hesabe's enquiry answer, or one written by `JSON.stringify`.
   *
   * @returns `undefined` when the value is not a transaction record.
   */
  static fromJSON(value: unknown): HesabeTransaction | undefined {
    if (!isJSONObject(value)) return undefined;
    const status = value['status'];
    if (typeof status !== 'string') return undefined;
    return new HesabeTransaction(status, value);
  }

  /**
   * Hesabe's record, unchanged, so a stored transaction reads back as the same value.
   * `JSON.stringify` calls it.
   */
  toJSON(): JSONObject {
    return this.record;
  }
}

/**
 * Hesabe sends ids as strings in some answers and as numbers in others. A number
 * past 2^53 has already lost digits by the time it is a JavaScript number, and a
 * rounded id is worse than none: the field is then empty. The SDK's own reader never
 * makes such a number, so this is for a record the app parsed itself.
 */
function text(record: JSONObject, key: string): string | undefined {
  const value = record[key];
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  return undefined;
}

/** Hesabe fills a card field it has nothing for with `-NA-`. */
function unlessNotApplicable(value: string | undefined): string | undefined {
  return value === '-NA-' ? undefined : value;
}

/**
 * How a payment ended. Every case comes from asking Hesabe, never from the redirect
 * and never from a wallet sheet saying "Done".
 *
 * Show it to the customer. Release the order from your server, which asks Hesabe
 * itself: a result that travelled through the device is not proof for fulfilment.
 */
export type PaymentResult =
  /** Hesabe confirms the payment. */
  | { readonly kind: 'paid'; readonly transaction: HesabeTransaction }
  /**
   * Hesabe authenticated the card and stored it for the session's customer. Nothing
   * was charged. Your server finds the card in its list of the customer's cards.
   */
  | { readonly kind: 'cardSaved'; readonly transaction: HesabeTransaction }
  /** Hesabe recorded the attempt and it did not go through. Nothing was charged. */
  | { readonly kind: 'failed'; readonly transaction: HesabeTransaction }
  /** Hesabe has the payment and has not settled it. Do not charge again. */
  | { readonly kind: 'pending'; readonly transaction: HesabeTransaction }
  /** The customer closed the payment and Hesabe has no transaction for the session. */
  | { readonly kind: 'canceled' }
  /**
   * The flow ended and the SDK could not find out how. The customer may have been
   * charged. Ask again with `HesabeClient.settle` or from your server.
   */
  | { readonly kind: 'unconfirmed'; readonly error: HesabeError }
  /**
   * The payment never started: the session was refused, or the first page never
   * showed. Nothing was charged.
   */
  | { readonly kind: 'notStarted'; readonly error: HesabeError };

/** Builds each `PaymentResult`. */
export const PaymentResult = {
  paid: (transaction: HesabeTransaction): PaymentResult => ({ kind: 'paid', transaction }),
  cardSaved: (transaction: HesabeTransaction): PaymentResult => ({
    kind: 'cardSaved',
    transaction,
  }),
  failed: (transaction: HesabeTransaction): PaymentResult => ({ kind: 'failed', transaction }),
  pending: (transaction: HesabeTransaction): PaymentResult => ({ kind: 'pending', transaction }),
  canceled: { kind: 'canceled' } as PaymentResult,
  unconfirmed: (error: HesabeError): PaymentResult => ({ kind: 'unconfirmed', error }),
  notStarted: (error: HesabeError): PaymentResult => ({ kind: 'notStarted', error }),
} as const;
