import { HesabeSavedCard, HesabeTransaction } from '../src/core';
import { parseJSON } from '../src/core/JSONValue';
import { client, fixture } from './support';

// Hesabe sends ids as strings today. A JavaScript number holds 15 to 16 digits, so an
// 18-digit id sent as a JSON number must not come back rounded.

const paymentID = '100000000000000001';

test('the fixture would be rounded by JSON.parse', () => {
  expect(String(JSON.parse(paymentID))).not.toBe(paymentID);
});

test('an id sent as a large number reads back as the digits sent', async () => {
  const body = fixture('enquiry-paid').replace(`"${paymentID}"`, paymentID);
  expect(body).toContain(`"PaymentID": ${paymentID},`);

  const attempts = await client([[200, body]]).transactions('84221700000000000000000000001');
  const transaction = attempts[0];
  if (!transaction) throw new Error('no transaction');

  expect(transaction.paymentID).toBe(paymentID);
  expect(transaction.rawJSON).toContain(paymentID);

  // Stored and read again, the digits are still the ones sent.
  const stored = JSON.stringify(transaction);
  const restored = HesabeTransaction.fromJSON(JSON.parse(stored));
  expect(restored).toEqual(transaction);
  expect(restored?.paymentID).toBe(paymentID);
});

test('a record the app parsed itself never gives a rounded id', () => {
  const record: unknown = JSON.parse(`{"status": "SUCCESSFUL", "PaymentID": ${paymentID}}`);
  const transaction = HesabeTransaction.fromJSON(record);
  expect(transaction?.status).toBe('SUCCESSFUL');
  expect(transaction?.paymentID).toBeUndefined();
});

test('only whole numbers too large for a JavaScript number are read as text', () => {
  expect(
    parseJSON(
      `{"id": 9007199254740993, "safe": 9007199254740991, "negative": -9007199254740993,
        "amount": 25.000, "small": 42, "exponent": 1e21,
        "text": "id 9007199254740993 and a \\"quoted\\" 9007199254740993",
        "list": [9007199254740993, 1]}`,
    ),
  ).toEqual({
    id: '9007199254740993',
    safe: 9007199254740991,
    negative: '-9007199254740993',
    amount: 25,
    small: 42,
    exponent: 1e21,
    text: 'id 9007199254740993 and a "quoted" 9007199254740993',
    list: ['9007199254740993', 1],
  });
  expect(parseJSON('9007199254740993')).toBe('9007199254740993');
  expect(parseJSON('{"id": 9007199254740993')).toBeUndefined();
  expect(parseJSON('not json')).toBeUndefined();
});

test('a saved card whose id has lost digits is not a card', () => {
  const card = { card_number: '512345xxxxxx0008', expiry_month: '01', expiry_year: '39' };
  expect(HesabeSavedCard.fromJSON({ ...card, card_id: 7 })?.id).toBe(7);
  expect(HesabeSavedCard.fromJSON({ ...card, card_id: '7' })?.id).toBe(7);
  expect(HesabeSavedCard.fromJSON({ ...card, card_id: 2 ** 60 })).toBeUndefined();
  expect(HesabeSavedCard.fromJSON({ ...card, card_id: '9007199254740993' })).toBeUndefined();
});
