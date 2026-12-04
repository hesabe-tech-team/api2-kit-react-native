import {
  PaymentMethod,
  ReturnURLs,
  type HesabeConfiguration,
  type HesabeEnvironment,
} from '@hesabe-pay/react-native';

/**
 * The gateway the sessions are created on. `SandboxMerchantServer` is fixed to the
 * sandbox, so this changes only when your own server creates the sessions.
 */
const environment: HesabeEnvironment = 'sandbox';

/**
 * The `responseUrl` and `failureUrl` every session is created with. The SDK ends
 * the payment when Hesabe navigates to it. Nothing is ever fetched from it.
 */
const returnURL = 'https://example.com/hesabe/return';

/**
 * The hosted Apple Pay button page, for example `'https://example.com/apple-pay.html'`.
 * `undefined` hides the button. The button is drawn on iOS only.
 */
const applePayPage: string | undefined = undefined;

const hesabe: HesabeConfiguration = {
  environment,
  returnURLs: new ReturnURLs(returnURL),
  merchantDisplayName: 'Hesabe Demo',
  applePayPageURL: applePayPage,
};

/**
 * Everything the app itself is told. None of it is secret: the sandbox keys are in
 * `SandboxMerchantServer.ts`, which stands in for your server.
 */
export const Config = {
  environment,
  returnURL,
  applePayPage,

  /** The Apple Pay payment type on your account: 11 KNET debit, 13 KNET international. */
  applePayMethod: PaymentMethod.applePayKNETDebit,

  /**
   * The price shown in the app, in fils: 0.250 KWD. The server charges its own copy
   * of it.
   */
  unitPrice: 250,

  hesabe,
} as const;

/**
 * The only place an amount becomes text: three decimals, as Hesabe writes amounts.
 *
 * @param fils the amount in thousandths of a dinar. Money is a whole number of fils
 *   everywhere in the demo, never a fraction: a JavaScript `number` does not hold
 *   `0.250` exactly.
 */
export function hesabeAmount(fils: number): string {
  const whole = Math.trunc(fils / 1000);
  return `${whole}.${String(fils % 1000).padStart(3, '0')}`;
}
