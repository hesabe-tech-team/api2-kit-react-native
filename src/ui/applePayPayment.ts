import {
  HesabePendingPayments,
  PendingPayment,
  type HesabeClient,
  type HesabeStore,
  type PaymentResult,
} from '../core';
import { trackPendingPayment } from '../core/HesabePendingPayments';

/** How long the button waits for Hesabe's redirect before it asks Hesabe itself. */
export const RETURN_TIMEOUT = 45_000;

/**
 * One payment of the Apple Pay button, from the moment the Apple Pay sheet hands it to
 * Hesabe until Hesabe has said how it ended.
 *
 * It is kept apart from the button's view on purpose. A screen can be popped, and the
 * button can be given another session, while Hesabe is still being asked. The customer
 * may have paid by then, and the pending token goes with the result, so nothing else
 * would report the payment: it is settled and reported with or without the button.
 */
export class ApplePayPayment {
  /** The token of the session this payment pays. */
  readonly token: string;

  private readonly client: HesabeClient;
  private readonly onResult: (result: PaymentResult) => void;
  private readonly onDone: () => void;
  private readonly store: HesabeStore | undefined;
  private state: 'ready' | 'processing' | 'settling' = 'ready';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private hasButton = true;

  /**
   * @param onResult the app's callback. Called once, with or without the button.
   * @param onDone tells the button the payment is over. Not called while detached.
   * @param store where pending payments are kept. `AsyncStorage` when left out.
   */
  constructor(
    token: string,
    client: HesabeClient,
    onResult: (result: PaymentResult) => void,
    onDone: () => void,
    store?: HesabeStore,
  ) {
    this.token = token;
    this.client = client;
    this.onResult = onResult;
    this.onDone = onDone;
    this.store = store;
  }

  /** True from the moment the Apple Pay sheet handed the payment to Hesabe. */
  get isUnderWay(): boolean {
    return this.state !== 'ready';
  }

  /** The sheet authorised and the page left for Hesabe, which now takes the payment. */
  processing(): void {
    if (this.state !== 'ready') return;
    this.state = 'processing';
    void trackPendingPayment(new PendingPayment(this.token, this.client.environment), this.store);
    // Hesabe redirects within seconds. If it never does, ask Hesabe and stop
    // spinning: by now the card may have been charged.
    this.timer = setTimeout(() => void this.settle(), RETURN_TIMEOUT);
  }

  /** Hesabe came back to a return URL, or the page was lost: Hesabe is asked now. */
  ended(): Promise<void> {
    if (this.state === 'ready') this.state = 'processing';
    return this.settle();
  }

  /**
   * The button has left the screen. Nothing is stopped: a payment being charged is
   * still settled and still reported. Only the button is no longer told.
   */
  detach(): void {
    this.hasButton = false;
  }

  /** The button is on screen again. */
  attach(): void {
    this.hasButton = true;
  }

  /** Reports once per session: the timeout and the return can both arrive. */
  private async settle(): Promise<void> {
    if (this.state !== 'processing') return;
    this.state = 'settling';
    if (this.timer !== undefined) clearTimeout(this.timer);

    const result = await this.client.settle(this.token, { afterReturn: true });
    // A pending or unconfirmed payment is left for recoverPayments() at the next launch.
    if (result.kind === 'paid' || result.kind === 'cardSaved' || result.kind === 'failed') {
      await HesabePendingPayments.resolve(this.token, this.store);
    }
    if (this.hasButton) this.onDone();
    this.onResult(result);
  }
}
