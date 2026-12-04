import { PaymentResult } from '../src/core';
import { HesabeStrings, opening, summary } from '../src/ui/HesabeStrings';

// The words of the sheet, which the iOS SDK keeps in `HesabeStrings.swift`.

test('the loader says which page is opening', () => {
  const { english, arabic } = HesabeStrings;
  expect(opening(english, 1, false)).toBe('Connecting to KNET…');
  expect(opening(arabic, 1, false)).toBe('جارٍ الاتصال بـ KNET…');
  expect(opening(english, 2, true)).toBe('Opening secure card form…');
  expect(opening(english, undefined, false)).toBe('Opening the payment page…');
});

test('a cancelled payment has no outcome to show', () => {
  expect(summary(HesabeStrings.english, PaymentResult.canceled)).toBeUndefined();
});
