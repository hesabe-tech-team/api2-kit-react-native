//  SANDBOX DEMO ONLY. Do not ship this file, and do not copy it into an app.
//
//  It does a merchant server's work inside the app, so the demo runs with nothing
//  else to start. To do that it holds Hesabe's published sandbox keys and encrypts
//  with them.
//
//  In a live app the merchant keys and this code are on your server, never in the app.
//  Anything bundled into an app can be read out of it, so keys in an app are keys
//  anyone can use: to create sessions for any amount, to read your transactions and to
//  charge your customers' saved cards.
//
//  What to build instead: each function of `SandboxMerchantServer` is one endpoint of
//  your server, which the app calls over HTTPS. The paths are yours to name.
//
//      POST /payments/session   {"quantity": 2, "saveCard": false}
//        answers  {"data": "9e5a960d...", "token": "842217...",
//                  "reference": "RN-1795564800000", "amount": "0.500"}
//      POST /payments/confirm   {"token": "842217..."}
//        answers  {"paid": true, "status": "SUCCESSFUL", "transaction": {...}}
//      POST /cards/session      {}
//        answers  as /payments/session, with "amount": "0.000"
//      GET  /cards
//        answers  {"cards": [...]}, Hesabe's list unchanged
//      POST /cards/charge       {"cardId": 2001, "quantity": 2}
//        answers  {"paid": true, "status": "CAPTURED", "amount": "0.500", ...}
//      POST /cards/remove       {"cardId": 2001}
//        answers  {"removed": true}
//
//  Your server takes the customer from its own login, never from a value the app
//  sends, and it owns the price: the app says what was ordered, never what it costs.

import { HesabeSavedCard, HesabeSession, HesabeTransaction } from '@hesabe-pay/react-native';
import { cbc } from '@noble/ciphers/aes.js';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { Config, hesabeAmount } from './Config';

/** What can go wrong between the demo's server and Hesabe. */
export class MerchantServerError extends Error {
  /**
   * `unreachable`: no answer arrived, and Hesabe may still have acted on the request.
   * `refused`: Hesabe answered, and not with what was asked for.
   */
  readonly kind: 'unreachable' | 'refused';

  private constructor(kind: 'unreachable' | 'refused', message: string) {
    super(message);
    this.name = 'MerchantServerError';
    this.kind = kind;
  }

  static unreachable(detail: string): MerchantServerError {
    return new MerchantServerError('unreachable', `Could not reach Hesabe: ${detail}`);
  }

  static refused(detail: string): MerchantServerError {
    return new MerchantServerError('refused', `The request was refused: ${detail}`);
  }
}

/**
 * Hesabe's published sandbox account. Yours come from Merchant Panel, Profile,
 * Merchant Keys, and exist on your server only.
 */
const Keys = {
  merchantCode: '842217',
  accessCode: 'c333729b-d060-4b74-a49d-7686a8353481',
  /** The AES-256 key, 32 characters. */
  secretKey: 'PkW64zMe5NVdrlPVNnjo2Jy9nOb7v1Xg',
  /** The AES initialisation vector, 16 characters. */
  ivKey: '5NVdrlPVNnjo2Jy9',
} as const;

/** Fixed to the sandbox. Nothing in this file can reach the live gateway. */
const gateway = 'https://sandbox.hesabe.com';

/** The server owns the price, in fils. The app sends what was ordered, never what it costs. */
const unitPrice = 250;

/** A session created with Hesabe's Checkout API. */
export interface Order {
  /** `response.data` from the Checkout API, which is all the SDK takes. */
  readonly session: HesabeSession;
  /** Hesabe's token for the session. The outcome is looked up by it. */
  readonly token: string;
  readonly reference: string;
  /** The amount Hesabe was asked for, with three decimals. */
  readonly amount: string;
}

/** What the server found when it asked Hesabe about a payment itself. */
export interface Confirmation {
  readonly paid: boolean;
  /** Hesabe's status word, or `NOT_FOUND`. */
  readonly status: string;
  /** Hesabe's record as the server read it. */
  readonly transaction: HesabeTransaction | undefined;
}

/** The status the server reports when Hesabe has no transaction for the token. */
export const NOT_FOUND = 'NOT_FOUND';

/** Hesabe's answer to the server charging a saved card. */
export interface Charge {
  readonly paid: boolean;
  /**
   * Hesabe's result code, `CAPTURED` when paid. `DECLINED` when the card was
   * refused.
   */
  readonly status: string;
  readonly amount?: string | undefined;
  readonly reference?: string | undefined;
  readonly token?: string | undefined;
  readonly paymentId?: string | undefined;
  readonly transactionId?: string | undefined;
  readonly trackId?: string | undefined;
  /** The issuer's authorisation code. */
  readonly auth?: string | undefined;
  /** Kuwait time (UTC+3) with no zone, as Hesabe writes it. */
  readonly paidOn?: string | undefined;
  /** Why the charge did not go through. */
  readonly message?: string | undefined;
  /** Hesabe's whole answer as indented JSON. */
  readonly raw?: string | undefined;
}

type JSONObject = { [key: string]: unknown };

/**
 * The demo's stand-in for your server: every Hesabe call that needs the merchant keys.
 * Each function is one endpoint of the server you build, named in its comment.
 */
export const SandboxMerchantServer = {
  // MARK: - Payments

  /**
   * `POST /payments/session`. Creates the session the SDK pays.
   *
   * @param saveCard puts the customer on the session, so Hesabe's card form offers to
   *   save the card.
   */
  async createSession(quantity: number, saveCard = false): Promise<Order> {
    const amount = price(quantity);
    const customer = saveCard ? await customerID() : undefined;
    return checkout(amount, `RN-${stamp()}`, customer);
  },

  /**
   * `POST /payments/confirm`. Asks Hesabe about a payment with the merchant keys.
   * What the app reports travelled through the customer's device, so this answer,
   * not the SDK's, is the one that releases an order.
   */
  async confirm(token: string): Promise<Confirmation> {
    // The token goes into the path, so it must not be able to change the path.
    if (!/^[0-9A-Za-z]+$/.test(token)) {
      throw MerchantServerError.refused('the token is not alphanumeric');
    }

    const answer = await send('GET', `api/transaction/${token}`);
    // A session nobody has paid has no transaction, and Hesabe says "not found".
    if (answer.isNotFound) return { paid: false, status: NOT_FOUND, transaction: undefined };
    const record = answer.record();
    return {
      paid: isPaid(record),
      status: text(record['status']) ?? 'UNKNOWN',
      transaction: HesabeTransaction.fromJSON(record),
    };
  },

  // MARK: - Saved cards

  /**
   * `POST /cards/session`. A session that saves a card and charges nothing: amount
   * `0.000` with the customer. The SDK shows Hesabe's card form for it and reports
   * `cardSaved`.
   */
  async createCardSession(): Promise<Order> {
    const customer = await customerID();
    return checkout(0, `RN-CARD-${stamp()}`, customer);
  },

  /**
   * `GET /cards`. The customer's saved cards, as Hesabe lists them. The SDK's
   * `HesabeSavedCard` reads each entry unchanged.
   */
  async savedCards(): Promise<HesabeSavedCard[]> {
    const customer = await storedCustomerID();
    if (customer === undefined) return [];
    const answer = await send('GET', 'api/direct-payment/cards', { customer_id: customer });
    const list = answer.payload()['cards'];
    if (!Array.isArray(list)) return [];
    const cards: HesabeSavedCard[] = [];
    for (const entry of list as unknown[]) {
      const card = HesabeSavedCard.fromJSON(entry);
      if (!card) throw MerchantServerError.refused("Hesabe's list of cards could not be read");
      cards.push(card);
    }
    return cards;
  },

  /**
   * `POST /cards/charge`. Charges a saved card. There is no page and no 3-D Secure:
   * Hesabe authenticated the card when it was saved. The answer is Hesabe's own, so
   * the payment is already confirmed.
   */
  async charge(card: HesabeSavedCard, quantity: number): Promise<Charge> {
    const amount = hesabeAmount(price(quantity));
    const customer = await storedCustomerID();
    if (customer === undefined) throw MerchantServerError.refused('this card is not saved');
    const reference = `RN-${stamp()}`;
    // With the customer on the charge, Hesabe refuses a card saved by anyone else.
    // Sent once and never again: Hesabe has no idempotency keys, so a retry is a
    // second charge.
    const answer = await send('POST', 'api/direct-payment/charge-card', {
      card_id: card.id,
      amount,
      customer_id: customer,
      order_reference: reference,
    });
    // The card was refused. That is an answer, not a request that went wrong.
    if (answer.isDecline) {
      return { paid: false, status: 'DECLINED', amount, reference, message: answer.message };
    }
    const payment = answer.payload();
    return {
      paid: isPaid(payment),
      status: text(payment['resultCode']) ?? 'UNKNOWN',
      amount: text(payment['amount']) ?? amount,
      reference,
      token: text(payment['paymentToken']),
      paymentId: text(payment['paymentId']),
      transactionId: text(payment['transactionId']),
      trackId: text(payment['trackID']),
      auth: text(payment['auth']),
      paidOn: text(payment['paidOn']),
      raw: prettyJSON(payment),
    };
  },

  /**
   * `POST /cards/remove`. Hesabe's call takes any card id of the merchant, so the
   * server checks that the card belongs to this customer first.
   */
  async remove(card: HesabeSavedCard): Promise<void> {
    const cards = await SandboxMerchantServer.savedCards();
    if (!cards.some((saved) => saved.id === card.id)) {
      throw MerchantServerError.refused('this card is not saved');
    }
    (await send('DELETE', `api/direct-payment/cards/${card.id}`, {})).payload();
  },
} as const;

// MARK: - The customer

const customerKey = `com.hesabe.demo.customer.${Keys.merchantCode}`;

async function storedCustomerID(): Promise<number | undefined> {
  const stored = await AsyncStorage.getItem(customerKey);
  return stored !== null && /^\d+$/.test(stored) ? Number.parseInt(stored, 10) : undefined;
}

/**
 * The Hesabe customer the saved cards belong to. The demo has one, created on
 * first use and remembered on the device. Your server keeps one per user account,
 * in the user's row.
 */
async function customerID(): Promise<number> {
  const existing = await storedCustomerID();
  if (existing !== undefined) return existing;
  // Hesabe refuses a second customer with the same email or mobile number.
  const digits = stamp().slice(-8);
  const customer = (
    await send('POST', 'api/direct-payment/customer', {
      name: 'Demo Customer',
      email: `rn-demo-${digits}@example.com`,
      mobile_number: digits,
    })
  ).payload();
  const id = text(customer['customer_id']);
  if (id === undefined || !/^\d+$/.test(id)) {
    throw MerchantServerError.refused('Hesabe did not return a customer');
  }
  await AsyncStorage.setItem(customerKey, id);
  return Number.parseInt(id, 10);
}

// MARK: - Hesabe's Checkout API

/**
 * `POST https://sandbox.hesabe.com/checkout`, the call that creates a session.
 *
 * @param amount in fils.
 * @param customer the Hesabe customer a card may be saved for.
 */
async function checkout(
  amount: number,
  reference: string,
  customer: number | undefined,
): Promise<Order> {
  const total = hesabeAmount(amount);
  const payload: JSONObject = {
    amount: total,
    currency: 'KWD',
    // 0 leaves the method to the app and the card gateway to Hesabe, so one
    // session serves KNET, cards and Apple Pay on any account.
    paymentType: 0,
    orderReferenceNumber: reference,
    // The address the SDK watches for. Nothing is ever fetched from it.
    responseUrl: Config.returnURL,
    failureUrl: Config.returnURL,
    version: '2.0',
  };
  if (customer !== undefined) {
    // With these, Hesabe's card form offers to save the card. A session with a
    // customer is a version 3.0 request.
    payload['saveCard'] = true;
    payload['customer_id'] = customer;
    payload['version'] = '3.0';
  }

  const answer = await send('POST', 'checkout', payload);
  // `data` is what the SDK takes. It opens this one payment and nothing else.
  const data = answer.payload()['data'];
  const token = text(answer.envelope['token']);
  if (typeof data !== 'string' || token === undefined) {
    throw MerchantServerError.refused('Hesabe returned no session');
  }
  try {
    return { session: new HesabeSession(data), token, reference, amount: total };
  } catch (error) {
    throw MerchantServerError.refused(described(error));
  }
}

/** The price of an order, in fils. */
function price(quantity: number): number {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    throw MerchantServerError.refused('the quantity must be from 1 to 20');
  }
  return unitPrice * quantity;
}

// MARK: - Hesabe's wire format

/**
 * Sends one request to Hesabe. The access code is a header. A payload gains the
 * merchant code and goes out encrypted as `data`: in the query of a GET, in the
 * body of anything else.
 */
async function send(method: string, path: string, payload?: JSONObject): Promise<Answer> {
  let url = `${gateway}/${path}`;
  let body: string | undefined;
  if (payload) {
    const data = cipher.encrypt(
      utf8Bytes(JSON.stringify({ ...payload, merchantCode: Keys.merchantCode })),
    );
    if (method === 'GET') {
      url += `?data=${data}`;
    } else {
      body = JSON.stringify({ data });
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  let status: number;
  let answer: string;
  try {
    const response = await fetch(url, {
      method,
      headers: {
        accessCode: Keys.accessCode,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body }),
      signal: controller.signal,
    });
    // Hesabe never redirects an API call. React Native's `fetch` cannot be told not to
    // follow one, so an answer that came from another address is not read. Your
    // server uses a client that does not follow redirects at all: following one sends
    // the access code to wherever it points.
    if (response.url !== '' && response.url.split('?')[0] !== url.split('?')[0]) {
      throw MerchantServerError.refused('Hesabe answered with a redirect');
    }
    status = response.status;
    answer = await response.text();
  } catch (error) {
    if (error instanceof MerchantServerError) throw error;
    throw MerchantServerError.unreachable(described(error));
  } finally {
    clearTimeout(timer);
  }
  return new Answer(status, envelope(answer, status));
}

/** What Hesabe's message says when a card is refused. */
const declineWords = [
  'insufficient funds',
  'do not honour',
  'do not honor',
  'declined',
  'not eligible for merchant-initiated charge',
  'expired card',
  'stolen',
  'lost card',
  'invalid card',
];

/** One answer from Hesabe: the HTTP status and the envelope, decrypted. */
class Answer {
  constructor(
    readonly status: number,
    readonly envelope: JSONObject,
  ) {}

  /**
   * Hesabe sets `status` to false when it refuses, and does not always change
   * the HTTP status to match.
   */
  get isRefusal(): boolean {
    return this.envelope['status'] === false || this.status >= 300;
  }

  /** Hesabe's words for a refusal, or the field errors when it lists those. */
  get message(): string {
    const message = this.envelope['message'];
    if (typeof message === 'string' && message !== '') return message;
    const fields = this.envelope['data'];
    if (isObject(fields)) {
      const lines: string[] = [];
      for (const [key, value] of Object.entries(fields)) {
        if (Array.isArray(value) && value.every((line) => typeof line === 'string')) {
          lines.push(`${key}: ${value.join(' ')}`);
        }
      }
      if (lines.length > 0) return lines.sort().join('\n');
    }
    return `Hesabe answered HTTP ${this.status}`;
  }

  /**
   * True when Hesabe has nothing under the key that was looked up. It says so
   * with HTTP 404 or in the message, and not always with both.
   */
  get isNotFound(): boolean {
    return this.status === 404 || (this.isRefusal && /not found/i.test(this.message));
  }

  /**
   * True when the card was refused, by its issuer or by Hesabe: "Invalid card or
   * customer" for a card the customer never saved (sandbox, November 2026).
   * Hesabe reports both as a refused request whose message says why.
   */
  get isDecline(): boolean {
    if (!this.isRefusal || [401, 403, 429].includes(this.status)) return false;
    const words = this.message.toLowerCase();
    return declineWords.some((word) => words.includes(word));
  }

  /** What was asked for: `response`, or `data` in the answers that name it so. */
  payload(): JSONObject {
    if (this.isRefusal) throw MerchantServerError.refused(this.message);
    const response = this.envelope['response'];
    if (isObject(response)) return response;
    const data = this.envelope['data'];
    return isObject(data) ? data : {};
  }

  /**
   * A transaction's fields. Hesabe's lookups do not agree on where the record
   * sits: it is the answer itself, or one level down in `data`.
   */
  record(): JSONObject {
    const payload = this.payload();
    const inner = payload['data'];
    if (isObject(inner) && inner['status'] !== undefined && inner['status'] !== null) return inner;
    return payload;
  }
}

/**
 * Hesabe answers in hex ciphertext when it accepts a request and in plain JSON
 * for most refusals, so the body is read for what it is, not for what the status
 * code suggests.
 */
function envelope(body: string, status: number): JSONObject {
  const trimmed = body.trim();
  if (isHex(trimmed)) return decrypted(trimmed);

  let json: unknown;
  try {
    json = JSON.parse(trimmed);
  } catch {
    json = undefined;
  }
  if (typeof json === 'string' && isHex(json)) return decrypted(json);
  if (isObject(json)) {
    const response = json['response'];
    if (typeof response === 'string' && isHex(response)) return decrypted(response);
    return json;
  }
  throw MerchantServerError.refused(`Hesabe answered HTTP ${status} with nothing readable`);
}

function decrypted(hex: string): JSONObject {
  let json: unknown;
  try {
    json = JSON.parse(utf8Text(cipher.decrypt(hex)));
  } catch {
    json = undefined;
  }
  if (!isObject(json)) throw unreadable();
  return json;
}

// MARK: - Reading Hesabe's answers

/**
 * True only when Hesabe says the money moved. The numeric status decides when
 * there is one: it does not change with casing or wording.
 */
function isPaid(record: JSONObject): boolean {
  const code = text(record['payment_status']);
  if (code !== undefined && /^[+-]?\d+$/.test(code)) {
    // 1 is paid. 6 is paid through a multivendor split.
    return [1, 6].includes(Number.parseInt(code, 10));
  }
  return ['status', 'result_code', 'resultCode'].some((key) => {
    const word = record[key];
    return (
      typeof word === 'string' &&
      ['SUCCESSFUL', 'SUCCESS', 'CAPTURED', 'PAID'].includes(word.trim().toUpperCase())
    );
  });
}

/** Hesabe sends ids as strings in some answers and as numbers in others. */
function text(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return undefined;
}

function isObject(value: unknown): value is JSONObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function prettyJSON(object: JSONObject): string {
  return JSON.stringify(sorted(object), null, 2);
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return (value as unknown[]).map(sorted);
  if (!isObject(value)) return value;
  const result: JSONObject = {};
  for (const key of Object.keys(value).sort()) result[key] = sorted(value[key]);
  return result;
}

/** Milliseconds since 1970, for a reference no other order of the demo has. */
function stamp(): string {
  return String(Date.now());
}

function described(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function unreadable(): MerchantServerError {
  return MerchantServerError.refused("Hesabe's answer could not be decrypted");
}

// MARK: - The cipher

/**
 * AES-256-CBC as Hesabe uses it: the payload is padded to a 32-byte block, not AES's
 * 16, every pad byte holds the pad length, and the result is written as lowercase hex.
 */
const cipher = {
  encrypt(plaintext: Uint8Array): string {
    const padLength = 32 - (plaintext.length % 32);
    const padded = new Uint8Array(plaintext.length + padLength).fill(padLength);
    padded.set(plaintext);
    return hexText(crypt().encrypt(padded));
  },

  decrypt(hex: string): Uint8Array {
    const ciphertext = new Uint8Array(hex.length / 2);
    for (let index = 0; index < ciphertext.length; index += 1) {
      ciphertext[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    }
    if (ciphertext.length === 0 || ciphertext.length % 16 !== 0) throw unreadable();
    const padded = crypt().decrypt(ciphertext);

    // Every pad byte holds the pad length. Some of Hesabe's answers are padded
    // with zeros instead.
    const last = padded[padded.length - 1] ?? 0;
    if (
      last >= 1 &&
      last <= 32 &&
      last <= padded.length &&
      padded.slice(padded.length - last).every((byte) => byte === last)
    ) {
      return padded.slice(0, padded.length - last);
    }
    let end = padded.length;
    while (end > 0 && padded[end - 1] === 0) end -= 1;
    return padded.slice(0, end);
  },
};

function crypt(): ReturnType<typeof cbc> {
  const key = utf8Bytes(Keys.secretKey);
  const iv = utf8Bytes(Keys.ivKey);
  if (key.length !== 32 || iv.length !== 16) {
    throw MerchantServerError.refused('the secret key must be 32 bytes and the IV key 16 bytes');
  }
  // No padding by the library: Hesabe's padding is added and removed above.
  return cbc(key, iv, { disablePadding: true });
}

function isHex(value: string): boolean {
  return value.length > 0 && value.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(value);
}

function hexText(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

/** Text as UTF-8 bytes. Percent-encoding writes UTF-8, on every JavaScript engine. */
function utf8Bytes(value: string): Uint8Array {
  const escaped = encodeURIComponent(value);
  const bytes: number[] = [];
  for (let index = 0; index < escaped.length; index += 1) {
    if (escaped[index] === '%') {
      bytes.push(Number.parseInt(escaped.slice(index + 1, index + 3), 16));
      index += 2;
    } else {
      bytes.push(escaped.charCodeAt(index));
    }
  }
  return Uint8Array.from(bytes);
}

function utf8Text(bytes: Uint8Array): string {
  let escaped = '';
  for (const byte of bytes) escaped += `%${byte.toString(16).padStart(2, '0')}`;
  return decodeURIComponent(escaped);
}
