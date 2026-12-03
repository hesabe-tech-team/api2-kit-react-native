import { parseURL } from './url';

/**
 * The `responseUrl` and `failureUrl` your server puts in every Checkout API request.
 *
 * Hesabe sends the customer to one of them when the payment ends. The SDK stops that
 * navigation before it loads, so neither has to exist, and both may be the same URL.
 * Which one was reached proves nothing: the outcome comes from a lookup.
 */
export class ReturnURLs {
  readonly success: string;
  readonly failure: string;

  /**
   * @param success the `responseUrl`.
   * @param failure the `failureUrl`. Left out, one URL is used as both.
   */
  constructor(success: string, failure: string = success) {
    this.success = success;
    this.failure = failure;
  }

  /** True when `url` is one of the two, whatever query Hesabe added to it. */
  matches(url: string): boolean {
    return same(url, this.success) || same(url, this.failure);
  }
}

function same(candidate: string, target: string): boolean {
  const a = parseURL(candidate);
  const b = parseURL(target);
  if (!a || !b) return false;
  return (
    a.scheme === b.scheme &&
    a.host === b.host &&
    a.port === b.port &&
    normalized(a.path) === normalized(b.path)
  );
}

function normalized(path: string): string {
  const trimmed = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  return trimmed === '' ? '/' : trimmed;
}
