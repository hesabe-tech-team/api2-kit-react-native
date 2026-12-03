import { CheckoutDetails } from './CheckoutDetails';
import { HesabeEnvironment } from './HesabeEnvironment';
import { HesabeError } from './HesabeError';
import { HesabePendingPayments, type HesabeStore } from './HesabePendingPayments';
import type { HesabeSession } from './HesabeSession';
import { HesabeTransaction, PaymentResult } from './HesabeTransaction';
import { isJSONObject } from './JSONValue';
import type { PaymentMethod } from './PaymentMethod';

/** One GET request to Hesabe. */
export interface HesabeRequest {
  readonly url: string;
  readonly headers: { readonly [name: string]: string };
  /** Milliseconds to wait for the answer. */
  readonly timeout: number;
}

/** Hesabe's answer: the HTTP status and the body as text. */
export interface HesabeResponse {
  readonly status: number;
  readonly body: string;
}

/** Sends one request. Replaced in tests. */
export type HesabeTransport = (request: HesabeRequest) => Promise<HesabeResponse>;

/** What a test replaces: the network and the clock. */
export interface HesabeClientDependencies {
  readonly transport?: HesabeTransport;
  /** Waits the given number of seconds. */
  readonly pause?: (seconds: number) => Promise<void>;
}

/**
 * The calls a device can make to Hesabe with a session and no merchant key: read the
 * session, build the payment page's address, and ask how the payment ended.
 *
 * Creating a session, refunds and everything else that needs the access code or the
 * secret key belong on your server.
 */
export class HesabeClient {
  readonly environment: HesabeEnvironment;
  private readonly transport: HesabeTransport;
  private readonly pause: (seconds: number) => Promise<void>;

  /**
   * @param environment the gateway your server creates sessions on.
   * @param dependencies for tests only: the network and the clock.
   */
  constructor(environment: HesabeEnvironment, dependencies: HesabeClientDependencies = {}) {
    this.environment = environment;
    this.transport = dependencies.transport ?? fetchTransport;
    this.pause = dependencies.pause ?? sleep;
  }

  // MARK: - Session

  /**
   * Reads the session's amount and enabled payment methods.
   *
   * @throws HesabeError of kind `rejected` when Hesabe does not accept the session,
   *   which is also its answer for one that was already paid.
   */
  async details(session: HesabeSession): Promise<CheckoutDetails> {
    const url = this.endpoint('api/checkout-details', [['data', session.data]]);
    const answer = await this.send(url);
    const envelope = detailsEnvelope(answer.body);
    if (!envelope) {
      throw HesabeError.rejected(`Hesabe answered HTTP ${answer.status}`);
    }
    if (answer.status !== 200 || !envelope.status || !envelope.response) {
      throw HesabeError.rejected(envelope.message ?? `Hesabe answered HTTP ${answer.status}`);
    }
    return envelope.response;
  }

  /**
   * The address of the payment page for a session.
   *
   * @param method the payment type to open directly. A session created with
   *   `paymentType` 0 goes straight to that method's page: `paymentType=1` answered
   *   with a redirect to KNET (sandbox, November 2026). Left out, it opens Hesabe's own
   *   page, which lists every enabled method.
   */
  paymentURL(session: HesabeSession, method?: PaymentMethod): string {
    const query: [string, string][] = [['data', session.data]];
    if (method !== undefined) query.push(['paymentType', String(method)]);
    return this.endpoint('payment', query);
  }

  /**
   * The address of Hesabe's embedded card form for a session: the card fields and
   * the pay button, served by Hesabe, with 3-D Secure inside the same page.
   *
   * Hesabe serves it to in-app web views only. A browser, and an iPad web view that
   * asks for desktop pages, get HTTP 403 (sandbox, November 2026).
   *
   * @param language `ar` for Arabic. Anything else is English.
   */
  cardFormURL(session: HesabeSession, language?: string): string {
    const query: [string, string][] = [['data', session.data]];
    if (language !== undefined) query.push(['locale', language.startsWith('ar') ? 'ar' : 'en']);
    return this.endpoint('pay/webview', query);
  }

  // MARK: - Outcome

  /**
   * Every attempt Hesabe recorded for a session token. Empty when it has none, which
   * means no payment reached Hesabe.
   */
  async transactions(token: string): Promise<HesabeTransaction[]> {
    // The token goes into the path, so it must not be able to change the path.
    if (!/^[0-9a-zA-Z]+$/.test(token)) {
      throw HesabeError.configuration('the session token is not alphanumeric');
    }
    const answer = await this.send(this.endpoint(`api/transaction/enquire/${token}`, []));
    const envelope = enquiryEnvelope(answer.body);

    // An unpaid session answers 404 {"status":false,"message":"Transaction not found"}.
    if (answer.status === 404 && envelope?.status === false) return [];
    if (answer.status !== 200 || !envelope) {
      throw HesabeError.connection(`Hesabe answered HTTP ${answer.status}`);
    }
    return envelope.transactions;
  }

  /**
   * Asks Hesabe how a payment ended.
   *
   * @param options.afterReturn `true` when the customer came back from the payment
   *   page, so a transaction is expected and the lookup is repeated for about ten
   *   seconds while Hesabe records it. `false` when the customer closed the page:
   *   one lookup, and no transaction means `canceled`.
   */
  async settle(token: string, options: { readonly afterReturn: boolean }): Promise<PaymentResult> {
    // Five lookups at most: Hesabe limits lookups to 30 a minute.
    const waits = options.afterReturn ? [0, 1, 2, 3, 4] : [0];
    let unsettled: HesabeTransaction | undefined;
    let lastError = HesabeError.noTransaction();

    for (const wait of waits) {
      if (wait > 0) await this.pause(wait);
      try {
        const attempts = await this.transactions(token);
        const paid = attempts.find((attempt) => attempt.isPaid);
        if (paid) return PaymentResult.paid(paid);
        const saved = attempts.find((attempt) => attempt.isCardSaved);
        if (saved) return PaymentResult.cardSaved(saved);
        const failed = attempts.find((attempt) => attempt.isFailed);
        if (failed) return PaymentResult.failed(failed);
        unsettled = attempts[0] ?? unsettled;
        lastError = HesabeError.noTransaction();
      } catch (error) {
        lastError = error instanceof HesabeError ? error : HesabeError.connection(described(error));
      }
    }

    if (unsettled) return PaymentResult.pending(unsettled);
    if (!options.afterReturn && lastError.kind === 'noTransaction') return PaymentResult.canceled;
    return PaymentResult.unconfirmed(lastError);
  }

  // MARK: - Pending payments

  /**
   * Settles payments this device started and never saw the end of: the app was
   * closed during 3-D Secure, or the customer never came back from a banking app.
   * Call it at launch. Each payment is reported once it is paid, saved or failed.
   *
   * @param store where pending payments are kept. `AsyncStorage` when left out.
   */
  async recoverPayments(store?: HesabeStore): Promise<PaymentResult[]> {
    await HesabePendingPayments.prune(undefined, store);
    const settled: PaymentResult[] = [];
    for (const pending of await HesabePendingPayments.all(store)) {
      if (pending.environment !== this.environment) continue;
      const result = await this.settle(pending.token, { afterReturn: false });
      if (result.kind === 'paid' || result.kind === 'cardSaved' || result.kind === 'failed') {
        await HesabePendingPayments.resolve(pending.token, store);
        settled.push(result);
      }
    }
    return settled;
  }

  // MARK: - Transport

  private endpoint(path: string, query: readonly (readonly [string, string])[]): string {
    const base = `${HesabeEnvironment.baseURL(this.environment)}/${path}`;
    if (query.length === 0) return base;
    const pairs = query.map(([name, value]) => `${name}=${encodeURIComponent(value)}`);
    return `${base}?${pairs.join('&')}`;
  }

  private async send(url: string): Promise<HesabeResponse> {
    try {
      return await this.transport({
        url,
        // Cache-Control asks for a fresh answer: a lookup that was answered from a
        // cache would report the payment as it was a moment ago.
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        timeout: 20_000,
      });
    } catch (error) {
      throw error instanceof HesabeError ? error : HesabeError.connection(described(error));
    }
  }
}

const fetchTransport: HesabeTransport = async (request) => {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, request.timeout);
  try {
    const response = await fetch(request.url, {
      method: 'GET',
      headers: request.headers,
      signal: controller.signal,
    });
    return { status: response.status, body: await response.text() };
  } catch (error) {
    throw timedOut ? HesabeError.connection('the request timed out') : error;
  } finally {
    clearTimeout(timer);
  }
};

function sleep(seconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, seconds * 1000);
  });
}

function described(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// MARK: - Wire shapes

function parsed(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

interface DetailsEnvelope {
  readonly status: boolean;
  readonly message: string | undefined;
  readonly response: CheckoutDetails | undefined;
}

function detailsEnvelope(body: string): DetailsEnvelope | undefined {
  const json = parsed(body);
  if (!isJSONObject(json)) return undefined;
  const status = json['status'];
  const message = json['message'] ?? undefined;
  if (typeof status !== 'boolean') return undefined;
  if (message !== undefined && typeof message !== 'string') return undefined;

  const rawResponse = json['response'] ?? undefined;
  if (rawResponse === undefined) return { status, message, response: undefined };
  const response = CheckoutDetails.fromJSON(rawResponse);
  return response ? { status, message, response } : undefined;
}

/** `{"status":true,"message":"Transaction found","data":{"data":[...]}}` */
interface EnquiryEnvelope {
  readonly status: boolean;
  readonly transactions: HesabeTransaction[];
}

function enquiryEnvelope(body: string): EnquiryEnvelope | undefined {
  const json = parsed(body);
  if (!isJSONObject(json)) return undefined;
  const status = json['status'];
  if (typeof status !== 'boolean') return undefined;

  const data = json['data'];
  const list = isJSONObject(data) ? transactionList(data['data']) : undefined;
  if (list) return { status, transactions: list };
  const single = HesabeTransaction.fromJSON(data);
  return { status, transactions: single ? [single] : [] };
}

function transactionList(value: unknown): HesabeTransaction[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const transactions: HesabeTransaction[] = [];
  for (const entry of value as unknown[]) {
    const transaction = HesabeTransaction.fromJSON(entry);
    if (!transaction) return undefined;
    transactions.push(transaction);
  }
  return transactions;
}
