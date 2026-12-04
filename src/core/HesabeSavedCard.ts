import { isJSONObject } from './JSONValue';

const BRAND_NAMES: { readonly [brand: string]: string } = {
  MASTERCARD: 'Mastercard',
  VISA: 'Visa',
  AMEX: 'American Express',
};

/**
 * A card a customer saved with Hesabe, in the shape of Hesabe's
 * `GET api/direct-payment/cards` answer.
 *
 * That call needs the merchant keys, so the app never makes it. Your server does, and
 * can pass each entry of `cards` through unchanged: `fromJSON` reads it. The app
 * shows the list, and your server charges the chosen `id` with
 * `POST api/direct-payment/charge-card`.
 */
export class HesabeSavedCard {
  /** Hesabe's `card_id`. Only your server can charge or remove it. */
  readonly id: number;
  /** The card number as Hesabe masks it, `****0008`. */
  readonly maskedNumber: string;
  readonly expiryMonth: string;
  readonly expiryYear: string;
  /** The scheme as Hesabe writes it, `MASTERCARD` or `VISA`. */
  readonly brand: string;
  readonly nameOnCard: string | undefined;

  private constructor(fields: {
    id: number;
    maskedNumber: string;
    expiryMonth: string;
    expiryYear: string;
    brand: string;
    nameOnCard: string | undefined;
  }) {
    this.id = fields.id;
    this.maskedNumber = fields.maskedNumber;
    this.expiryMonth = fields.expiryMonth;
    this.expiryYear = fields.expiryYear;
    this.brand = fields.brand;
    this.nameOnCard = fields.nameOnCard;
  }

  /** The digits Hesabe leaves visible, `0008`. */
  get lastFour(): string {
    return this.maskedNumber.replace(/[^0-9]/g, '').slice(-4);
  }

  /** `MM/YY`, as printed on the card. */
  get expiry(): string {
    return `${this.expiryMonth}/${this.expiryYear}`;
  }

  /** A line for a list: `Mastercard •••• 0008`. */
  get displayName(): string {
    const key = this.brand.toUpperCase().replace(/_/g, ' ');
    return `${BRAND_NAMES[key] ?? capitalized(key)} •••• ${this.lastFour}`;
  }

  /**
   * Reads one entry of `cards` in Hesabe's answer.
   *
   * @returns `undefined` when the value is not a saved card.
   */
  static fromJSON(value: unknown): HesabeSavedCard | undefined {
    if (!isJSONObject(value)) return undefined;
    // Hesabe sends ids as numbers in some answers and as strings in others.
    const rawId = value['card_id'];
    let id: number;
    if (typeof rawId === 'number') {
      id = rawId;
    } else if (typeof rawId === 'string' && /^[+-]?\d+$/.test(rawId)) {
      id = Number.parseInt(rawId, 10);
    } else {
      return undefined;
    }
    // An id past 2^53 has lost digits as a number, and would charge another card.
    if (!Number.isSafeInteger(id)) return undefined;

    const maskedNumber = value['card_number'];
    const expiryMonth = value['expiry_month'] ?? '';
    const expiryYear = value['expiry_year'] ?? '';
    const brand = value['brand'] ?? '';
    const nameOnCard = value['name_on_card'] ?? undefined;
    if (
      typeof maskedNumber !== 'string' ||
      typeof expiryMonth !== 'string' ||
      typeof expiryYear !== 'string' ||
      typeof brand !== 'string' ||
      (nameOnCard !== undefined && typeof nameOnCard !== 'string')
    ) {
      return undefined;
    }
    return new HesabeSavedCard({ id, maskedNumber, expiryMonth, expiryYear, brand, nameOnCard });
  }
}

/** `UNION PAY` as `Union Pay`. */
function capitalized(words: string): string {
  return words.toLowerCase().replace(/(^|\s)\S/g, (first) => first.toUpperCase());
}
