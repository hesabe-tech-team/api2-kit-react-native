import { readAmount } from '../src/core/amount';
import { HesabeSession } from '../src/core';
import { client, hex } from './support';

// What this port adds to the iOS SDK's own logic: JavaScript has no decimal type, so
// amounts are read as text.

test('an amount keeps three decimals whichever way Hesabe writes it', () => {
  expect(readAmount(1)?.formatted).toBe('1.000');
  expect(readAmount('25.000')?.formatted).toBe('25.000');
  expect(readAmount(0.25)?.formatted).toBe('0.250');
  expect(readAmount('0.2')?.formatted).toBe('0.200');
  expect(readAmount('1234567.891')?.formatted).toBe('1234567.891');
  expect(readAmount(' 5 ')?.formatted).toBe('5.000');
});

test('an amount is rounded half up, in decimal', () => {
  // 1.0005 is not a binary fraction: as a float it sits just under the half.
  expect(readAmount('1.0005')?.formatted).toBe('1.001');
  expect(readAmount('1.0004')?.formatted).toBe('1.000');
  expect(readAmount('9.9995')?.formatted).toBe('10.000');
  expect(readAmount(1e-7)?.formatted).toBe('0.000');
  expect(readAmount('2.5e1')?.formatted).toBe('25.000');
});

test('zero is told apart from an amount that rounds to it', () => {
  expect(readAmount('0.000')?.isZero).toBe(true);
  expect(readAmount(0)?.isZero).toBe(true);
  expect(readAmount('0.0004')).toEqual({ formatted: '0.000', isZero: false });
});

test('what is not a number is not an amount', () => {
  for (const value of ['', 'abc', '1.2.3', '1,000', '.', Number.NaN, null, undefined, true, {}]) {
    expect(readAmount(value)).toBeUndefined();
  }
});

test('details with an amount that is not a number are not read', async () => {
  const answer = '{"status":true,"response":{"token":"8422173","amount":"free"}}';
  await expect(client([[200, answer]]).details(new HesabeSession(hex))).rejects.toMatchObject({
    kind: 'rejected',
    detail: 'Hesabe answered HTTP 200',
  });
});
