import { HesabeError } from './HesabeError';

/**
 * One payment, as your server created it with Hesabe's Checkout API.
 *
 * It holds the `response.data` string from the Checkout API answer and nothing else.
 * That string opens one payment and cannot create another, so it is safe on the device.
 * The merchant keys that produced it stay on your server.
 */
export class HesabeSession {
  /** The hex string Hesabe's payment page and wallet scripts take as `data`. */
  readonly data: string;

  /**
   * @param data `response.data` from the Checkout API. A session created with
   *   `embeddedPayment` comes wrapped in base64 JSON; that form is accepted too.
   * @throws HesabeError of kind `configuration` for anything else.
   */
  constructor(data: string) {
    const trimmed = data.trim();
    if (isHex(trimmed)) {
      this.data = trimmed;
      return;
    }
    // An embedded session is base64 JSON {data, token, session_id, ...}. Hesabe's
    // payment page and checkout-details answer 400 for the wrapper and take the
    // inner `data` (sandbox, November 2026).
    const inner = innerData(trimmed);
    if (inner === undefined) {
      throw HesabeError.configuration(
        "the session is not the response.data string from Hesabe's Checkout API",
      );
    }
    this.data = inner;
  }
}

function isHex(text: string): boolean {
  return /^[0-9a-fA-F]+$/.test(text);
}

function innerData(base64: string): string | undefined {
  const decoded = decodeBase64(base64);
  if (decoded === undefined) return undefined;
  let wrapper: unknown;
  try {
    wrapper = JSON.parse(decoded);
  } catch {
    return undefined;
  }
  if (typeof wrapper !== 'object' || wrapper === null || Array.isArray(wrapper)) return undefined;
  const inner = (wrapper as Record<string, unknown>)['data'];
  return typeof inner === 'string' && isHex(inner) ? inner : undefined;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Decodes padded base64 to text. Written out because `atob` is not in every JavaScript
 * engine React Native has shipped, and the wrapper is a few hundred bytes.
 */
function decodeBase64(text: string): string | undefined {
  if (text.length === 0 || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) {
    return undefined;
  }
  const body = text.replace(/=+$/, '');
  let escaped = '';
  let bits = 0;
  let held = 0;
  for (const character of body) {
    held = (held << 6) | ALPHABET.indexOf(character);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      escaped += '%' + ((held >> bits) & 0xff).toString(16).padStart(2, '0');
    }
  }
  try {
    // The bytes are UTF-8, which is what percent-decoding reads.
    return decodeURIComponent(escaped);
  } catch {
    return undefined;
  }
}
