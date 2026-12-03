/** What went wrong, as one of four kinds. */
export type HesabeErrorKind = 'configuration' | 'connection' | 'rejected' | 'noTransaction';

/**
 * Everything the SDK can report going wrong. It never carries a key or a card number.
 *
 * `kind` says which of the four it is, `detail` is the reason behind it, and `message`
 * is a sentence that can be shown.
 */
export class HesabeError extends Error {
  readonly kind: HesabeErrorKind;

  /** The reason, without the sentence around it. Empty for `noTransaction`. */
  readonly detail: string;

  private constructor(kind: HesabeErrorKind, detail: string, message: string) {
    super(message);
    this.name = 'HesabeError';
    this.kind = kind;
    this.detail = detail;
  }

  /** The app set something up wrongly. Raised before any payment page opens. */
  static configuration(detail: string): HesabeError {
    return new HesabeError('configuration', detail, `Hesabe is not set up correctly: ${detail}`);
  }

  /** Hesabe could not be reached, or the connection dropped. */
  static connection(detail: string): HesabeError {
    return new HesabeError('connection', detail, `Could not reach Hesabe: ${detail}`);
  }

  /**
   * Hesabe refused the session: it is malformed, already used, or from the other
   * environment. Create a new one on your server.
   */
  static rejected(detail: string): HesabeError {
    return new HesabeError(
      'rejected',
      detail,
      `Hesabe did not accept the payment session: ${detail}`,
    );
  }

  /** The payment flow ended and Hesabe has no transaction for the session yet. */
  static noTransaction(): HesabeError {
    return new HesabeError('noTransaction', '', 'Hesabe has no record of this payment yet.');
  }

  /** True when both report the same thing. */
  equals(other: HesabeError): boolean {
    return this.kind === other.kind && this.detail === other.detail;
  }
}
