import { PaymentMethod, type PaymentResult } from '../core';
import { deviceLanguage } from './deviceLanguage';

/**
 * The few words the SDK shows itself. English or Arabic by the device language;
 * replace any of them to match your app:
 *
 *     const strings = { ...HesabeStrings.english, paid: 'Thank you' };
 *
 * The sheet is laid out right to left when `languageCode` starts with `ar`.
 */
export interface HesabeStrings {
  /** The language Hesabe's card form is asked for: `en` or `ar`. */
  readonly languageCode: string;
  readonly cancel: string;
  readonly chooseMethod: string;
  /** The title above the card form when the session saves a card and charges nothing. */
  readonly addCard: string;
  /** Under the loader while the session is read, before any payment page opens. */
  readonly preparing: string;
  /**
   * Under the loader while one method's page opens. `%@` is the method's name:
   * "Connecting to KNET…".
   */
  readonly connecting: string;
  /** Under the loader while Hesabe's embedded card form opens. */
  readonly openingCardForm: string;
  /** Under the loader while Hesabe's own page, with every method, opens. */
  readonly openingPaymentPage: string;
  readonly confirming: string;
  readonly processing: string;
  readonly paid: string;
  readonly cardSaved: string;
  readonly notPaid: string;
  readonly pending: string;
  readonly unconfirmed: string;
  readonly tryAgain: string;
}

const english: HesabeStrings = {
  languageCode: 'en',
  cancel: 'Cancel',
  chooseMethod: 'Pay with',
  addCard: 'Add a card',
  preparing: 'Preparing your payment…',
  connecting: 'Connecting to %@…',
  openingCardForm: 'Opening secure card form…',
  openingPaymentPage: 'Opening the payment page…',
  confirming: 'Confirming your payment…',
  processing: 'Processing',
  paid: 'Payment complete',
  cardSaved: 'Card saved',
  notPaid: 'Payment not completed',
  pending: 'Your payment is being processed',
  unconfirmed: "We couldn't confirm this payment yet",
  tryAgain: 'Try again',
};

const arabic: HesabeStrings = {
  languageCode: 'ar',
  cancel: 'إلغاء',
  chooseMethod: 'ادفع بواسطة',
  addCard: 'إضافة بطاقة',
  preparing: 'جارٍ تجهيز الدفع…',
  connecting: 'جارٍ الاتصال بـ %@…',
  openingCardForm: 'جارٍ فتح نموذج البطاقة الآمن…',
  openingPaymentPage: 'جارٍ فتح صفحة الدفع…',
  confirming: 'جارٍ تأكيد الدفع…',
  processing: 'جارٍ المعالجة',
  paid: 'تم الدفع',
  cardSaved: 'تم حفظ البطاقة',
  notPaid: 'لم يكتمل الدفع',
  pending: 'عملية الدفع قيد المعالجة',
  unconfirmed: 'تعذّر تأكيد الدفع حتى الآن',
  tryAgain: 'أعد المحاولة',
};

export const HesabeStrings = {
  english,
  arabic,

  /** Arabic when the device's first language is Arabic, English otherwise. */
  get automatic(): HesabeStrings {
    return deviceLanguage().startsWith('ar') ? arabic : english;
  },
} as const;

/** True when the strings are read right to left. */
export function isRightToLeft(strings: HesabeStrings): boolean {
  return strings.languageCode.startsWith('ar');
}

/**
 * The line under the loader while a payment page opens.
 *
 * @param method the method whose page opens, `undefined` for Hesabe's own page.
 * @param inCardForm `true` when the page is Hesabe's embedded card form.
 */
export function opening(
  strings: HesabeStrings,
  method: PaymentMethod | undefined,
  inCardForm: boolean,
): string {
  if (inCardForm) return strings.openingCardForm;
  if (method === undefined) return strings.openingPaymentPage;
  return strings.connecting.split('%@').join(PaymentMethod.displayName(method));
}

/** The line shown for a settled payment, and whether it reads as a success. */
export function summary(
  strings: HesabeStrings,
  result: PaymentResult,
): { readonly succeeded: boolean; readonly message: string } | undefined {
  switch (result.kind) {
    case 'paid':
      return { succeeded: true, message: strings.paid };
    case 'cardSaved':
      return { succeeded: true, message: strings.cardSaved };
    case 'failed':
      return { succeeded: false, message: strings.notPaid };
    case 'pending':
      return { succeeded: false, message: strings.pending };
    case 'unconfirmed':
      return { succeeded: false, message: strings.unconfirmed };
    case 'canceled':
    case 'notStarted':
      return undefined;
  }
}
