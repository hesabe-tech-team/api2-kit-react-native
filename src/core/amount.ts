/** An amount read from Hesabe without binary floating point arithmetic. */
export interface Amount {
  /** The amount rounded half up to three decimals, as Hesabe writes it: `1.000`. */
  readonly formatted: string;
  /** True when the amount is exactly zero, before any rounding. */
  readonly isZero: boolean;
}

const DECIMAL = /^([+-])?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

// No amount needs more digits than this, and a longer exponent would build a string of
// that many zeros.
const LARGEST_EXPONENT = 30;

/**
 * Reads an amount Hesabe sent as a JSON string or a JSON number. The digits are moved as
 * text, never as a `number`: KWD has three decimals, and binary floats do not hold them.
 *
 * @returns `undefined` when the value is not a decimal number.
 */
export function readAmount(value: unknown): Amount | undefined {
  let text: string;
  if (typeof value === 'number' && Number.isFinite(value)) {
    // The shortest text that reads back as the same number, which for an amount of
    // fifteen digits or fewer is what Hesabe wrote.
    text = String(value);
  } else if (typeof value === 'string') {
    text = value.trim();
  } else {
    return undefined;
  }

  const match = DECIMAL.exec(text);
  if (!match) return undefined;
  const whole = match[2] ?? '';
  const fraction = match[3] ?? '';
  if (whole.length + fraction.length === 0) return undefined;
  const exponent = match[4] === undefined ? 0 : Number.parseInt(match[4], 10);
  if (Math.abs(exponent) > LARGEST_EXPONENT) return undefined;

  let digits = whole + fraction;
  let point = whole.length + exponent;
  if (point < 0) {
    digits = '0'.repeat(-point) + digits;
    point = 0;
  } else if (point > digits.length) {
    digits = digits + '0'.repeat(point - digits.length);
  }

  const isZero = /^0*$/.test(digits);
  const decimals = digits.slice(point);
  let thousandths = digits.slice(0, point) + decimals.slice(0, 3).padEnd(3, '0');
  if (decimals.charAt(3) >= '5') thousandths = incremented(thousandths);
  thousandths = thousandths.replace(/^0+/, '').padStart(4, '0');

  const negative = match[1] === '-' && /[1-9]/.test(thousandths);
  return {
    formatted: `${negative ? '-' : ''}${thousandths.slice(0, -3)}.${thousandths.slice(-3)}`,
    isZero,
  };
}

/** Adds one to a number written in decimal digits. */
function incremented(digits: string): string {
  let result = '';
  let carry = true;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    const digit: number = digits.charCodeAt(index) - 48 + (carry ? 1 : 0);
    carry = digit === 10;
    result = String(carry ? 0 : digit) + result;
  }
  return carry ? '1' + result : result;
}
