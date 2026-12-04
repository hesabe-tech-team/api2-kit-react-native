import {
  HesabeClient,
  HesabeError,
  HesabePendingPayments,
  HesabeSavedCard,
  HesabeSession,
  HesabeTransaction,
  PaymentMethod,
  PaymentResult,
  PendingPayment,
  ReturnURLs,
} from '../src/core';
import { trackPendingPayment } from '../src/core/HesabePendingPayments';
import { client, fixture, hex, memoryStore, type Answer } from './support';

/** The base64 of a text, as a server would write it. */
function base64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

/** The error a call threw, or a failure when it threw none. */
async function failure(work: () => Promise<unknown>): Promise<unknown> {
  try {
    await work();
  } catch (error) {
    return error;
  }
  throw new Error('expected an error');
}

// Answers Hesabe gave on the sandbox in November 2026, replayed without a network.
// One test for each test of the iOS SDK's HesabeTests.swift, in the same order.

// MARK: - Session

test('a session takes the hex data', () => {
  expect(new HesabeSession(` ${hex}\n`).data).toBe(hex);
});

test('a session unwraps an embedded session', () => {
  const wrapper = JSON.stringify({
    data: hex,
    token: '84221700000000000000000000004',
    payment_types: ['1', '2'],
  });
  expect(new HesabeSession(base64(wrapper)).data).toBe(hex);
});

test('a session refuses anything else', () => {
  const refusal = "the session is not the response.data string from Hesabe's Checkout API";
  expect(() => new HesabeSession('')).toThrow(refusal);
  expect(() => new HesabeSession(`https://sandbox.hesabe.com/payment?data=${hex}`)).toThrow(
    refusal,
  );
});

// MARK: - Details

test('details read the sandbox answer', async () => {
  const log: string[] = [];
  const session = new HesabeSession(hex);
  const details = await client([[200, fixture('checkout-details')]], log).details(session);

  expect(details.token).toBe('84221700000000000000000000002');
  expect(details.formattedAmount).toBe('KWD 1.000');
  expect(details.requestedMethod).toBe(0);
  expect(details.paymentMethods).toContain(PaymentMethod.knet);
  expect(details.paymentMethods).toContain(PaymentMethod.amex);
  expect(details.paymentMethods.some((method) => PaymentMethod.isGooglePay(method))).toBe(true);
  expect(details.applePayMethods).toEqual([9, 10, 11, 13]);
  expect(details.directGateways).toEqual([PaymentMethod.cardCyberSource]);
  expect(details.directCardSchemes).toEqual(['VISA', 'MASTERCARD']);
  expect(details.hasCustomer).toBe(false);
  expect(details.offersCardSaving).toBe(false);
  expect(details.isCardVerification).toBe(false);

  expect(log[0]).toBe(`https://sandbox.hesabe.com/api/checkout-details?data=${hex}`);
});

test('details reject a session Hesabe refuses', async () => {
  const session = new HesabeSession(hex);
  const error = await failure(() =>
    client([[400, fixture('checkout-details-rejected')]]).details(session),
  );

  expect(error).toBeInstanceOf(HesabeError);
  expect(
    (error as HesabeError).equals(HesabeError.rejected('Failed to decrypt data parameter')),
  ).toBe(true);
});

test('details recognise a session that only saves a card', async () => {
  const session = new HesabeSession(hex);
  const details = await client([[200, fixture('checkout-details-verify')]]).details(session);

  expect(details.formattedAmount).toBe('KWD 0.000');
  expect(details.hasCustomer).toBe(true);
  expect(details.offersCardSaving).toBe(true);
  expect(details.isCardVerification).toBe(true);
  expect(details.directGateways).toEqual([PaymentMethod.card]);
});

// MARK: - Methods

test('cards use the form on either gateway', async () => {
  const session = new HesabeSession(hex);
  const { knet, card, amex, cardCyberSource } = PaymentMethod;
  // The sandbox on 27 November 2026: types 2 and 5 enabled, the form on gateway 5.
  const cyberSource = await client([[200, fixture('checkout-details')]]).details(session);
  expect(cyberSource.offered([knet, card, amex])).toEqual([knet, card, amex]);
  expect(cyberSource.usesCardForm(card)).toBe(true);
  expect(cyberSource.usesCardForm(cardCyberSource)).toBe(true);
  // American Express is not among the schemes the form lists, and KNET is no card.
  expect(cyberSource.usesCardForm(amex)).toBe(false);
  expect(cyberSource.usesCardForm(knet)).toBe(false);

  // The sandbox on 17 November 2026: the form on gateway 2.
  const mpgs = await client([[200, fixture('checkout-details-verify')]]).details(session);
  expect(mpgs.usesCardForm(card)).toBe(true);
});

test('a card type stands for the one the account has', async () => {
  // The lists a production account answered with on 27 November 2026: cards
  // through CyberSource, type 5, and no type 2.
  const { knet, card, amex, cardCyberSource } = PaymentMethod;
  const details = await client([[200, fixture('checkout-details-cybersource')]]).details(
    new HesabeSession(hex),
  );

  expect(details.offered([knet, card, amex])).toEqual([knet, cardCyberSource]);
  expect(details.offered([card, cardCyberSource])).toEqual([cardCyberSource]);
  // Google Pay is enabled on the account and is never offered.
  expect(details.offered([amex, 16])).toEqual([]);
  expect(details.usesCardForm(cardCyberSource)).toBe(true);
});

test('without a direct gateway a card opens the payment page', async () => {
  const answer = '{"status":true,"response":{"token":"8422173","amount":1,"paymentMethods":[1,2]}}';
  const details = await client([[200, answer]]).details(new HesabeSession(hex));

  expect(details.offered([PaymentMethod.card])).toEqual([PaymentMethod.card]);
  expect(details.usesCardForm(PaymentMethod.card)).toBe(false);
});

// MARK: - Payment page

test("the payment URL opens Hesabe's page or one method", () => {
  const production = new HesabeClient('production');
  const session = new HesabeSession(hex);
  expect(production.paymentURL(session)).toBe(`https://api.hesabe.com/payment?data=${hex}`);
  expect(production.paymentURL(session, PaymentMethod.knet)).toBe(
    `https://api.hesabe.com/payment?data=${hex}&paymentType=1`,
  );
});

test('a logo is named by its payment type', () => {
  expect(PaymentMethod.logoURL(PaymentMethod.card)).toBe(
    'https://hesabe-assets-ir.s3.eu-west-1.amazonaws.com/landingpage/assets/2.png',
  );
});

test('the card form URL carries the session and the language', () => {
  const sandbox = new HesabeClient('sandbox');
  const session = new HesabeSession(hex);
  expect(sandbox.cardFormURL(session)).toBe(`https://sandbox.hesabe.com/pay/webview?data=${hex}`);
  expect(sandbox.cardFormURL(session, 'ar-KW')).toBe(
    `https://sandbox.hesabe.com/pay/webview?data=${hex}&locale=ar`,
  );
  expect(sandbox.cardFormURL(session, 'fr')).toBe(
    `https://sandbox.hesabe.com/pay/webview?data=${hex}&locale=en`,
  );
});

// MARK: - Outcome

test('settle reports a paid payment', async () => {
  const log: string[] = [];
  const result = await client([[200, fixture('enquiry-paid')]], log).settle(
    '84221700000000000000000000001',
    { afterReturn: true },
  );

  if (result.kind !== 'paid') throw new Error(result.kind);
  expect(result.transaction.amount).toBe('25.000');
  expect(result.transaction.orderReference).toBe('ORDER-1001');
  expect(result.transaction.paymentType).toBe('KNET');
  expect(log).toEqual([
    'https://sandbox.hesabe.com/api/transaction/enquire/84221700000000000000000000001',
  ]);
});

test("a transaction keeps Hesabe's whole record", async () => {
  const attempts = await client([[200, fixture('enquiry-paid')]]).transactions(
    '84221700000000000000000000001',
  );
  const transaction = attempts[0];
  if (!transaction) throw new Error('no transaction');

  expect(transaction.trackID).toBe('300001');
  expect(transaction.terminal).toBe('000001');
  expect(transaction.authCode).toBe('B00400');
  // The sandbox fills the card fields of a KNET payment with "-NA-".
  expect(transaction.cardType).toBeUndefined();
  expect(transaction.maskedCard).toBeUndefined();
  // Fields the SDK has no name for are still in the record.
  expect(transaction.rawJSON).toContain('service_type');
  expect(transaction.rawJSON).toContain('Payment Gateway');

  // Stored and read again, it is the same transaction.
  const stored = JSON.stringify(transaction);
  expect(HesabeTransaction.fromJSON(JSON.parse(stored))).toEqual(transaction);
});

test('settle waits for Hesabe to record the payment', async () => {
  const log: string[] = [];
  const notFound: Answer = [404, fixture('enquiry-not-found')];
  const paid: Answer = [200, fixture('enquiry-paid')];
  const result = await client([notFound, notFound, paid], log).settle(
    '84221700000000000000000000001',
    { afterReturn: true },
  );

  expect(result.kind).toBe('paid');
  expect(log).toHaveLength(3);
});

test('closing an unpaid session is a cancellation', async () => {
  const log: string[] = [];
  const result = await client([[404, fixture('enquiry-not-found')]], log).settle(
    '84221700000000000000000000003',
    { afterReturn: false },
  );

  expect(result).toEqual(PaymentResult.canceled);
  expect(log).toHaveLength(1);
});

test('a return with no transaction is unconfirmed, not failed', async () => {
  const log: string[] = [];
  const result = await client([[404, fixture('enquiry-not-found')]], log).settle(
    '84221700000000000000000000003',
    { afterReturn: true },
  );

  if (result.kind !== 'unconfirmed') throw new Error(result.kind);
  expect(result.error.equals(HesabeError.noTransaction())).toBe(true);
  expect(log).toHaveLength(5);
});

test('an unreachable Hesabe is unconfirmed even after Cancel', async () => {
  const result = await client([[503, '<html>']]).settle('84221700000000000000000000003', {
    afterReturn: false,
  });

  if (result.kind !== 'unconfirmed') throw new Error(result.kind);
  expect(result.error.equals(HesabeError.connection('Hesabe answered HTTP 503'))).toBe(true);
});

test('a failed attempt is reported as failed', async () => {
  const failed = '{"status":true,"data":{"data":[{"status":"FAILED","amount":"1.000","Id":7}]}}';
  const result = await client([[200, failed]]).settle('8422171', { afterReturn: true });

  if (result.kind !== 'failed') throw new Error(result.kind);
  expect(result.transaction.isPaid).toBe(false);
});

test('a saved card is not reported as a payment', async () => {
  const result = await client([[200, fixture('enquiry-card-saved')]]).settle(
    '84221700000000000000000000005',
    { afterReturn: true },
  );

  if (result.kind !== 'cardSaved') throw new Error(result.kind);
  expect(result.transaction.amount).toBe('0.000');
  expect(result.transaction.status).toBe('AUTHORIZED');
  expect(result.transaction.isPaid).toBe(false);
});

test('an authorisation with an amount is not a saved card', async () => {
  const held = '{"status":true,"data":{"data":[{"status":"AUTHORIZED","amount":"1.000","Id":8}]}}';
  const result = await client([[200, held]]).settle('8422172', { afterReturn: true });

  expect(result.kind).toBe('pending');
});

// MARK: - Saved cards

test("saved cards decode Hesabe's list", () => {
  const list = JSON.parse(fixture('saved-cards')) as { cards: unknown[] };
  const cards = list.cards.map((entry) => {
    const card = HesabeSavedCard.fromJSON(entry);
    if (!card) throw new Error('not a saved card');
    return card;
  });

  expect(cards.map((card) => card.id)).toEqual([2001, 2002]);
  expect(cards[0]?.displayName).toBe('Mastercard •••• 0008');
  expect(cards[0]?.expiry).toBe('01/39');
  expect(cards[1]?.displayName).toBe('Visa •••• 1019');
  expect(cards[1]?.nameOnCard).toBe('Test Customer');
});

test('the token cannot change the path', async () => {
  const log: string[] = [];
  const error = await failure(() => client([[200, '']], log).transactions('../checkout'));

  expect(error).toBeInstanceOf(HesabeError);
  expect((error as HesabeError).kind).toBe('configuration');
  expect(log).toHaveLength(0);
});

// MARK: - Return URLs

test('return URLs match whatever query Hesabe adds', () => {
  const urls = new ReturnURLs(
    'https://example.com/hesabe/return',
    'https://example.com/hesabe/failed/',
  );
  expect(urls.matches('https://example.com/hesabe/return?data=9e5a')).toBe(true);
  expect(urls.matches('https://EXAMPLE.com/hesabe/failed?data=9e5a')).toBe(true);
  expect(urls.matches('https://example.com/hesabe/returning')).toBe(false);
  expect(urls.matches('https://sandbox.hesabe.com/payment?data=9e5a')).toBe(false);
});

test("return URLs match an app's own scheme and no look-alike", () => {
  const app = new ReturnURLs('myshop://hesabe/return');
  expect(app.matches('myshop://hesabe/return?data=9e5a')).toBe(true);
  expect(app.matches('MYSHOP://HESABE/return/')).toBe(true);
  expect(app.matches('https://hesabe/return?data=9e5a')).toBe(false);
  expect(app.matches('myshop://hesabe/other')).toBe(false);

  const noHost = new ReturnURLs('myshop:/return');
  expect(noHost.matches('myshop:/return?data=9e5a')).toBe(true);

  const web = new ReturnURLs('https://example.com/return');
  expect(web.matches('https://example.com.example.net/return')).toBe(false);
  expect(web.matches('https://example.com:8443/return')).toBe(false);
  expect(web.matches('http://example.com/return')).toBe(false);
});

// MARK: - Pending payments

test('pending payments survive until resolved', async () => {
  const store = memoryStore();
  const tokens = async () => (await HesabePendingPayments.all(store)).map((one) => one.token);
  const monthAgo = new Date(Date.now() - 30 * 86_400_000);

  await trackPendingPayment(new PendingPayment('a1', 'sandbox'), store);
  await trackPendingPayment(new PendingPayment('a1', 'sandbox'), store);
  await trackPendingPayment(new PendingPayment('old', 'sandbox', monthAgo), store);
  expect(await tokens()).toEqual(['old', 'a1']);

  await HesabePendingPayments.prune(undefined, store);
  expect(await tokens()).toEqual(['a1']);

  await HesabePendingPayments.resolve('a1', store);
  expect(await tokens()).toEqual([]);
});
