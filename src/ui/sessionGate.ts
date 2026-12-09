/**
 * Decides when the checkout sheet's `session` prop presents.
 *
 * A session is the same session whatever object holds it, so sessions are told apart
 * by their `data`: an app that builds a new `HesabeSession` on every render still pays
 * each one once. Setting the prop to `null` forgets the session, so the same one can
 * be presented again after a `notStarted`. A session that arrives while another is
 * being presented is ignored: the sheet shows one payment at a time, and the payment
 * on screen is not answered with an error about the other.
 */
export class SessionGate {
  private presented: string | undefined;

  /**
   * @param data the `data` of the `session` prop. `undefined` when the prop is empty.
   * @param isPresenting true while the sheet is presenting a payment.
   * @returns true when this session is to be presented now.
   */
  admits(data: string | undefined, isPresenting: boolean): boolean {
    if (data === undefined) {
      this.presented = undefined;
      return false;
    }
    if (data === this.presented || isPresenting) return false;
    this.presented = data;
    return true;
  }
}
