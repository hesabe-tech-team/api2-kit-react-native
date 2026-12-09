import type { HesabeEnvironment } from './HesabeEnvironment';
import type { ReturnURLs } from './ReturnURLs';

/** Everything the SDK is told once, at start-up. None of it is secret. */
export interface HesabeConfiguration {
  /** The gateway your server creates sessions on. */
  readonly environment: HesabeEnvironment;

  /**
   * The `responseUrl` and `failureUrl` your server sends to the Checkout API. The
   * SDK ends the payment when Hesabe navigates to either.
   */
  readonly returnURLs: ReturnURLs;

  /** Shown in the bar above the payment page. */
  readonly merchantDisplayName?: string | undefined;

  /**
   * The hosted page that draws the Apple Pay button, `hosting/apple-pay.html` in this
   * repository. Apple Pay starts only on a page served over HTTPS from a domain
   * registered with Apple, so it cannot ship inside the app. Needed by
   * `HesabeApplePayButton` only.
   */
  readonly applePayPageURL?: string | undefined;
}
