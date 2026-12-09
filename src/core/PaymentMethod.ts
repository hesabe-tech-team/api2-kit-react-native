/**
 * A Hesabe payment type id. Hesabe calls it `paymentType`.
 *
 * It is a number, not a closed set, so a type Hesabe adds later still works: pass its id.
 */
export type PaymentMethod = number;

const LOGOS = 'https://hesabe-assets-ir.s3.eu-west-1.amazonaws.com/landingpage/assets';

export const PaymentMethod = {
  knet: 1,
  /**
   * Visa and Mastercard. The id is the MPGS one. On an account whose cards go through
   * CyberSource the checkout sheet offers type 5 for it: see `CheckoutDetails.offered`.
   */
  card: 2,
  /** Visa and Mastercard through CyberSource. */
  cardCyberSource: 5,
  /**
   * American Express. On an account that has type 8 and not 7, the checkout sheet
   * offers 8 for it.
   */
  amex: 7,
  /** American Express through MPGS. */
  amexMPGS: 8,
  applePayMPGS: 9,
  applePayCyberSource: 10,
  applePayKNETDebit: 11,
  applePayKNETCredit: 12,
  applePayKNETInternational: 13,
  applePayAmex: 14,
  deema: 18,
  samsungPay: 20,

  /**
   * True for the four card types, which Hesabe's Direct Method takes: 2 and 5 are
   * Visa and Mastercard, 7 and 8 are American Express.
   */
  isCard(method: PaymentMethod): boolean {
    return method === 2 || method === 5 || method === 7 || method === 8;
  },

  /** True for the two American Express types, 7 and 8. */
  isAmex(method: PaymentMethod): boolean {
    return method === 7 || method === 8;
  },

  /** True for the six Apple Pay types, 9 to 14. */
  isApplePay(method: PaymentMethod): boolean {
    return method >= 9 && method <= 14;
  },

  /**
   * True for Google Pay, type 16. It is not part of this SDK, so the method list
   * never offers it, even when the account has it enabled.
   */
  isGooglePay(method: PaymentMethod): boolean {
    return method === 16;
  },

  /**
   * Hesabe's logo for the method: a PNG in Hesabe's assets bucket, named by the
   * payment type id. Hesabe has none for some ids, and the address then answers 404.
   */
  logoURL(method: PaymentMethod): string {
    return `${LOGOS}/${method}.png`;
  },

  /** The name shown in the method list. */
  displayName(method: PaymentMethod): string {
    switch (method) {
      case 1:
        return 'KNET';
      case 2:
      case 5:
        return 'Visa / Mastercard';
      case 7:
      case 8:
        return 'American Express';
      case 9:
      case 10:
        return 'Apple Pay';
      case 11:
      case 12:
        return 'Apple Pay (KNET)';
      case 13:
        return 'Apple Pay (international cards)';
      case 14:
        return 'Apple Pay (American Express)';
      case 18:
        return 'Deema';
      case 20:
        return 'Samsung Pay';
      default:
        return `Payment method ${method}`;
    }
  },
} as const;

/**
 * The payment type for the same cards on Hesabe's other card gateway: 2 and 5 are
 * one pair, 7 and 8 the other. `undefined` for every method that is not a card.
 */
export function sameCardsOnOtherGateway(method: PaymentMethod): PaymentMethod | undefined {
  switch (method) {
    case 2:
      return PaymentMethod.cardCyberSource;
    case 5:
      return PaymentMethod.card;
    case 7:
      return PaymentMethod.amexMPGS;
    case 8:
      return PaymentMethod.amex;
    default:
      return undefined;
  }
}
