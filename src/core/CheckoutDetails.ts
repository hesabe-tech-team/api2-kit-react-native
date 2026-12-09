import { readAmount } from './amount';
import { isJSONObject } from './JSONValue';
import { PaymentMethod, sameCardsOnOtherGateway } from './PaymentMethod';

/**
 * What Hesabe says about a session before anything is paid: the amount and the
 * payment methods enabled for it. Read from `api/checkout-details`, which takes the
 * session's `data` and no merchant key.
 */
export class CheckoutDetails {
  /** Hesabe's token for the session. The outcome is looked up by it. */
  readonly token: string;
  /**
   * The amount with three decimals, as Hesabe writes it: `1.000`. A string, because KWD
   * has three decimals and a JavaScript `number` does not hold them exactly.
   */
  readonly amount: string;
  readonly currency: string;
  /** The payment type the server asked for. `0` leaves the choice to the customer. */
  readonly requestedMethod: PaymentMethod;
  /** Every payment type enabled for this session. */
  readonly paymentMethods: readonly PaymentMethod[];
  /** The Apple Pay types among them, as Hesabe lists them for its Apple Pay script. */
  readonly applePayMethods: readonly PaymentMethod[];
  /**
   * The card gateways behind Hesabe's embedded card form on this account, as payment
   * type ids. `[5]`, CyberSource, on the sandbox and on a production account on
   * 27 November 2026. `[2]`, MPGS, on the sandbox ten days earlier. Empty when the
   * account has no Direct Method.
   */
  readonly directGateways: readonly PaymentMethod[];
  /**
   * The card schemes the form accepts, as Hesabe names them: `VISA` and `MASTERCARD`
   * with CyberSource, and also `DINERS_CLUB` and `UNION_PAY` with MPGS (sandbox,
   * November 2026).
   */
  readonly directCardSchemes: readonly string[];
  /** True when your server put a Hesabe customer on the session (`customer_id`). */
  readonly hasCustomer: boolean;
  /** True when the card form offers to save the card: `saveCard` with a customer. */
  readonly offersCardSaving: boolean;

  /** True when the amount is exactly zero, whatever it rounds to. */
  private readonly amountIsZero: boolean;

  private constructor(fields: {
    token: string;
    amount: string;
    amountIsZero: boolean;
    currency: string;
    requestedMethod: PaymentMethod;
    paymentMethods: readonly PaymentMethod[];
    applePayMethods: readonly PaymentMethod[];
    directGateways: readonly PaymentMethod[];
    directCardSchemes: readonly string[];
    hasCustomer: boolean;
    offersCardSaving: boolean;
  }) {
    this.token = fields.token;
    this.amount = fields.amount;
    this.amountIsZero = fields.amountIsZero;
    this.currency = fields.currency;
    this.requestedMethod = fields.requestedMethod;
    this.paymentMethods = fields.paymentMethods;
    this.applePayMethods = fields.applePayMethods;
    this.directGateways = fields.directGateways;
    this.directCardSchemes = fields.directCardSchemes;
    this.hasCustomer = fields.hasCustomer;
    this.offersCardSaving = fields.offersCardSaving;
  }

  /**
   * True for a session that saves a card and charges nothing: amount `0.000` with a
   * customer. The card form then reads "Save Card" in place of "Pay".
   */
  get isCardVerification(): boolean {
    return this.amountIsZero && this.hasCustomer;
  }

  /**
   * The methods among `requested` that this session can be paid with, in the order
   * asked for. Google Pay is left out.
   *
   * Hesabe has one payment type per card gateway, and the gateway is Hesabe's
   * setting for the account, not the app's choice. So a card type the session does
   * not have stands for the type it has for the same cards: `PaymentMethod.card` is
   * offered as type 5 on an account with 5 and not 2, which is what a production
   * account listed in November 2026.
   */
  offered(requested: readonly PaymentMethod[]): PaymentMethod[] {
    const offered: PaymentMethod[] = [];
    for (const method of requested) {
      if (PaymentMethod.isGooglePay(method)) continue;
      const enabled = this.paymentMethods.includes(method)
        ? method
        : sameCardsOnOtherGateway(method);
      if (enabled === undefined || !this.paymentMethods.includes(enabled)) continue;
      if (!offered.includes(enabled)) offered.push(enabled);
    }
    return offered;
  }

  /**
   * True when the method is paid in Hesabe's embedded card form: a card type, on an
   * account with a direct card gateway. The form uses that gateway whichever card type
   * was asked for: a session created with payment type 2 saved its card as `CYBS` on
   * the sandbox on 26 November 2026. Every other method opens Hesabe's payment page.
   */
  usesCardForm(method: PaymentMethod): boolean {
    if (!PaymentMethod.isCard(method) || this.directGateways.length === 0) return false;
    // Hesabe's name for American Express in this list has not been seen: no account
    // the SDK was run against has it (November 2026). The names seen are capitals
    // with underscores, as in `UNION_PAY`, so `AMEX` and `AMERICAN_EXPRESS` both count.
    return (
      !PaymentMethod.isAmex(method) ||
      this.directCardSchemes.some((scheme) => scheme.toUpperCase().startsWith('AM'))
    );
  }

  /** The amount as Hesabe writes it: the currency and three decimals, `KWD 1.000`. */
  get formattedAmount(): string {
    return `${this.currency} ${this.amount}`;
  }

  /**
   * Reads the `response` object of Hesabe's `api/checkout-details` answer.
   *
   * @returns `undefined` when the value is not one.
   */
  static fromJSON(value: unknown): CheckoutDetails | undefined {
    if (!isJSONObject(value)) return undefined;
    const token = value['token'];
    if (typeof token !== 'string') return undefined;

    // Hesabe sends the amount as a number here and as a string elsewhere, and the
    // payment type as "0" (sandbox, November 2026). Both spellings are read.
    const amount = readAmount(value['amount']);
    if (!amount) return undefined;

    const currency = value['currency'] ?? 'KWD';
    const requestedMethod = methodId(value['paymentTypeId']);
    const paymentMethods = list(value['paymentMethods'], integer);
    const applePayMethods = list(value['applePay'], applePayId);
    const directGateways = list(value['activeDirectGatewayIds'], integer);
    const directCardSchemes = list(value['directSupportedCardTypes'], text);
    const hasCustomer = value['hasCustomer'] ?? false;
    const offersCardSaving = value['merchantSaveCard'] ?? false;

    if (
      typeof currency !== 'string' ||
      requestedMethod === undefined ||
      !paymentMethods ||
      !applePayMethods ||
      !directGateways ||
      !directCardSchemes ||
      typeof hasCustomer !== 'boolean' ||
      typeof offersCardSaving !== 'boolean'
    ) {
      return undefined;
    }

    return new CheckoutDetails({
      token,
      amount: amount.formatted,
      amountIsZero: amount.isZero,
      currency,
      requestedMethod,
      paymentMethods,
      applePayMethods,
      directGateways,
      directCardSchemes,
      hasCustomer,
      offersCardSaving,
    });
  }
}

function integer(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function applePayId(value: unknown): number | undefined {
  return isJSONObject(value) ? integer(value['id']) : undefined;
}

/** `"0"`, `0` or absent. Text that is not a whole number counts as `0`. */
function methodId(value: unknown): number | undefined {
  if (value === undefined || value === null) return 0;
  if (typeof value === 'string') return /^[+-]?\d+$/.test(value) ? Number.parseInt(value, 10) : 0;
  return integer(value);
}

/** An absent list is empty. A list with an entry of the wrong shape is not read. */
function list<T>(value: unknown, read: (entry: unknown) => T | undefined): T[] | undefined {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return undefined;
  const entries: T[] = [];
  for (const entry of value as unknown[]) {
    const item = read(entry);
    if (item === undefined) return undefined;
    entries.push(item);
  }
  return entries;
}
