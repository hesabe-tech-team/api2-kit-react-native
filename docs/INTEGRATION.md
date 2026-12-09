# Hesabe React Native SDK: integration guide

The Hesabe React Native SDK adds KNET, Visa and Mastercard, saved cards and Apple Pay to
a React Native app, on Android and on iOS. Your server creates a payment session with
your merchant keys. The app hands the session to the SDK. The SDK shows the payment,
follows the customer through KNET, 3-D Secure or Apple Pay, asks Hesabe how the payment
ended, and returns that to your app.

The app holds no merchant key and does no encryption. A card number is typed into
Hesabe's own card form and never passes through your app's code or your server.

This guide goes from an empty project to a paid order in six steps, then covers each use
case with its code. [How it works](HOW-IT-WORKS.md) explains what happens underneath.
The code comes from the complete app in [`example/`](../example).

| Pay | Choose a method | Card form | Result |
|---|---|---|---|
| <img src="images/home.png" width="190" alt="The demo's home screen"> | <img src="images/method-list.png" width="190" alt="The SDK's method list"> | <img src="images/card-form.png" width="190" alt="Hesabe's card form in the sheet"> | <img src="images/result-paid.png" width="190" alt="The demo's result screen"> |

## Requirements

- React Native 0.81 or later with React 19.
- With Expo, SDK 58 or later. Expo SDK 54 to 57 install `react-native-webview` 13, and
  the SDK asks for 14.
- Android and iOS, in the versions your React Native version supports.
- Three packages in your app, which the SDK names as peer dependencies. Each range is
  the major version the SDK has been run with, and npm warns about any other:

| Package | Version | The SDK uses it for |
|---|---|---|
| `react-native-webview` | 14 | Hesabe's payment page, the card form and the Apple Pay button. |
| `@react-native-async-storage/async-storage` | 2 | The tokens of payments in flight, kept across launches. |
| `react-native-safe-area-context` | 5 | Keeping the sheet clear of the status bar and the home indicator. |

- No native code of its own and no config plugin. The package is TypeScript source, which
  Metro compiles with your app. An app written in JavaScript uses it the same way.
- No permission beyond internet access, which a React Native app has already, and no
  entry in `AndroidManifest.xml` or `Info.plist`. Banking apps are opened with
  `Linking.openURL`, which needs no declared schemes.

What ran on which versions. The three packages are in the order of the table above:

| React Native | React | Expo SDK | The three packages | What ran |
|---|---|---|---|---|
| 0.88.1 | 19.3.0 | 58 | 14.0.1, 2.2.0, 5.11.1 | The example in this repository: payments on an Android emulator and on an iOS simulator. |
| 0.88.1 | 19.3.0 | none | 14.0.1, 2.2.0, 5.11.1 | A new React Native Community CLI app with the package installed from Git: type-check, a Jest test, a bundle for iOS and a build for Android, on every push. No payment. |
| 0.81.6 | 19.1.4 | none | 14.0.1, 2.2.0, 5.11.1 | The same app and the same checks, on every push. No payment. |

Nothing else has been run: no Expo SDK before 58, no `react-native-webview` 13 or 15 and
later, no async-storage 3.

The package has two entry points:

| Import from | Use it when |
|---|---|
| `@hesabe-pay/react-native` | You want the checkout sheet and the Apple Pay button. It includes everything in the core. |
| `@hesabe-pay/react-native/core` | You draw every screen yourself. It has sessions, lookups and results, and no React component. |

The Apple Pay button is for iOS. On Android it draws nothing, and the method list never
offers an Apple Pay type. Google Pay, type 16, is not part of this SDK.

## What you need from Hesabe

1. A merchant account with its keys from Merchant Panel, Profile, Merchant Keys: merchant
   code, access code, secret key (32 characters), IV key (16 characters). They go on your
   server, never in the app.
2. For cards in the embedded form and for saved cards: the Direct Method enabled on your
   account. Email support@hesabe.com.
3. For the Apple Pay button: Apple Pay enabled on your account (email support@hesabe.com)
   and a domain of yours registered with Apple through Hesabe (email
   itsupport@hesabe.com). [Add the Apple Pay button](#add-the-apple-pay-button) has the
   details.

Hesabe's sandbox account, published in its documentation, is enough for every step
except Apple Pay.

## Step 1. Add the SDK

The package is `@hesabe-pay/react-native`. It is not on npm at the time of writing, so it
is installed from this repository, at the tag of the version.

### In a bare React Native app

```sh
npm install github:hesabe-tech-team/api2-kit-react-native#v1.1.0
npm install react-native-webview@14 @react-native-async-storage/async-storage@2 react-native-safe-area-context@5
cd ios && pod install
```

The three packages are native modules, and React Native links them by itself. The SDK
adds nothing to the `Podfile` or to Gradle.

### In an Expo app

```sh
npm install github:hesabe-tech-team/api2-kit-react-native#v1.1.0
npx expo install react-native-webview @react-native-async-storage/async-storage react-native-safe-area-context
```

`npx expo install` picks the versions of the three packages that match your Expo SDK. On
SDK 58 they are 14.0.1, 2.2.0 and 5.11.1. There is no config plugin to add to
`app.json`. Build the app as you do already, with `npx expo run:android`,
`npx expo run:ios` or EAS Build. The demo in [`example/`](../example) is an Expo app
built this way. The SDK has not been run in Expo Go.

### What the install gives you

npm records the commit it installed in `package-lock.json`, so every machine builds the
same version. Commit that file.

The package is TypeScript source, with nothing built ahead of time. Metro compiles it
with your app's own Babel preset, and a TypeScript app checks it with its own compiler
settings.

Check: `import { HesabeCheckoutSheet } from '@hesabe-pay/react-native'` type-checks, and
the app builds for Android and for iOS.

### If your app has Jest tests

A test that imports a screen with the SDK in it needs two additions. Jest compiles
nothing in `node_modules` until it is told to, and the package is TypeScript source:
without the first addition the test stops with `SyntaxError: Unexpected token 'export'`
in `node_modules/@hesabe-pay/react-native`. Jest also runs in Node, where the three
packages the SDK stands on have no native side.

In `jest.config.js`, add `@hesabe-pay` to the packages Jest compiles and name a setup
file. Keep the `preset` line your app has:

```js
module.exports = {
  preset: '@react-native/jest-preset',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@hesabe-pay)/)',
  ],
  setupFiles: ['./jest.setup.js'],
};
```

In `jest.setup.js`, give each of the three a stand-in. Two of them ship their own:

```js
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
// Without its own stand-in, `SafeAreaProvider` draws nothing under Jest.
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
```

The pattern is React Native's own with `@hesabe-pay` added. Both files are the ones in
[`.github/consumer/`](../.github/consumer), which CI copies into a new React Native
Community CLI app before it runs a test that renders the app and finds the sheet in it,
on React Native 0.88.1 and 0.81.6.
With the `jest-expo` preset, add `@hesabe-pay` to that preset's own pattern. That has
not been run.

Check: `npm test` passes with a test that renders a screen holding the sheet.

## Step 2. Create the session on your server

A session is one payment. Your server creates it with the Checkout API, the same request
Hesabe's other integrations use: `POST https://sandbox.hesabe.com/checkout` on the
sandbox and `POST https://api.hesabe.com/checkout` in production, encrypted with your
keys, with your access code in the `accessCode` header. This is the payload before
encryption:

```json
{
  "merchantCode": "842217",
  "amount": "1.000",
  "currency": "KWD",
  "paymentType": 0,
  "orderReferenceNumber": "ORDER-1001",
  "responseUrl": "https://example.com/hesabe/return",
  "failureUrl": "https://example.com/hesabe/return",
  "version": "2.0"
}
```

| Field | What to send |
|---|---|
| `merchantCode` | Your merchant code. |
| `amount` | A string with exactly three decimals. Your server computes it. |
| `currency` | `KWD`. |
| `paymentType` | `0`. The app chooses the method, so one session serves every method. |
| `orderReferenceNumber` | Your own order number. Hesabe returns it with the payment. |
| `responseUrl`, `failureUrl` | The same two URLs for every payment. Nothing has to exist at them: the SDK ends the payment when Hesabe navigates to either, and never shows the page. |
| `version` | `"2.0"`. A session that carries a customer for saved cards is `"3.0"`. |

Hesabe's answer is encrypted the same way. Decrypted, it has the session's `token` and
`response.data`:

```json
{
  "status": true,
  "code": 200,
  "token": "842217...",
  "response": { "data": "9e5a960d..." }
}
```

- `response.data` is what the app needs. It is a hex string of about 190 characters. It
  opens this one payment and cannot create another, so it is safe on the device.
- `token` is what your server looks the payment up by afterwards. Store it with the
  order.

The endpoint your app calls is yours to shape. The app says what was ordered, never what
it costs, and gets the session back. This is the one the demo is written against:

```http
POST /payments/session
{"quantity": 2}

200 OK
{"data": "9e5a960d...", "token": "842217...", "reference": "ORDER-1001", "amount": "0.500"}
```

Check: open `https://sandbox.hesabe.com/payment?data=` followed by the `data` string in a
browser. Hesabe's payment page appears.

## Step 3. Configure the SDK

```ts
import { ReturnURLs, type HesabeConfiguration } from '@hesabe-pay/react-native';

const configuration: HesabeConfiguration = {
  environment: 'sandbox',
  returnURLs: new ReturnURLs('https://example.com/hesabe/return'),
  merchantDisplayName: 'Example Store',
};
```

| Value | What it is |
|---|---|
| `environment` | `'sandbox'` or `'production'`. A session works only on the gateway that created it. |
| `returnURLs` | The `responseUrl` and `failureUrl` from Step 2. The SDK ends the payment when Hesabe navigates to either. `new ReturnURLs(success, failure)` takes two different ones. |
| `merchantDisplayName` | The title above the payment page. |
| `applePayPageURL` | The hosted Apple Pay button page. Needed by the Apple Pay button only. |

None of these is secret. Create the configuration once, outside your components, and
reuse it.

## Step 4. Present the checkout

The sheet is a component. Render it once, in the screen that takes payments. It draws
nothing until it has a session, and it presents when `session` becomes a session:

```tsx
import {
  HesabeCheckoutSheet,
  HesabeSession,
  PaymentMethod,
  type PaymentResult,
} from '@hesabe-pay/react-native';

const [session, setSession] = useState<HesabeSession | null>(null);

// When the customer taps Pay:
setSession(new HesabeSession(dataFromYourServer));

<HesabeCheckoutSheet
  session={session}
  configuration={configuration}
  methods={[PaymentMethod.knet, PaymentMethod.card]}
  onResult={(result) => {
    setSession(null);
    handle(result);
  }}
/>;
```

`onResult` is called once for each session, and it is the place to set `session` back to
`null`. `new HesabeSession` throws a `HesabeError` for a string that is not Hesabe's
`response.data`.

- The sheet tells sessions apart by their `data`, not by the object. A new
  `HesabeSession` for the session on screen presents nothing new, so the prop can be
  built during a render.
- A session presents once. To present the same one again, which only makes sense after
  `notStarted`, set the prop to `null` and then to the session.
- A session set while another is being presented is ignored. Set the next one after
  `onResult`.

With a ref, `present` returns the result as a promise. The sheet still has to be
rendered:

```tsx
import { type HesabeCheckoutSheetHandle } from '@hesabe-pay/react-native';

const sheet = useRef<HesabeCheckoutSheetHandle>(null);

<HesabeCheckoutSheet ref={sheet} configuration={configuration} />;

const result = await sheet.current?.present(session, [
  PaymentMethod.knet,
  PaymentMethod.card,
]);
```

The sheet is on screen as soon as it has a session. It shows a loader while it reads the
session, while the payment page opens and while it asks Hesabe how the payment ended, so
a tap is always answered. The customer leaves through Cancel, and the sheet closes itself
when the payment has a result.

| | iOS | Android |
|---|---|---|
| How the sheet is shown | A form sheet over your screen. | The full screen. |
| Swiping it away | Not possible. | Not applicable. |
| The Back button | | Acts as Cancel: Hesabe is asked once, as after Cancel. |
| The Apple Pay types in the method list | Offered when the account has them. | Never offered. |
| The web data of a payment | A store of its own, in memory, gone with the sheet. | The app's shared web view profile: cookies and cache are cleared when a payment opens, not when it ends. |
| A first page that does not load | Reported at once when no connection can be made. A load that stalls later ends after 60 seconds. | Reported at once. |

The sheet brings its own `SafeAreaProvider` inside its modal, so it works whether or not
your app has one. One sheet presents one payment at a time: a second `present` while a
payment is on screen reports `notStarted`. A sheet that is removed from the screen during
a payment acts as Cancel.

Check: on the sandbox, pay with KNET test card `8888880000000001`, expiry `09/30`, PIN
`1234`. The sheet shows "Payment complete" and reports `paid`.

## Step 5. Handle the result

The sheet reports one of seven results, told apart by `result.kind`. Every one comes from
asking Hesabe, never from the redirect.

```ts
function handle(result: PaymentResult): void {
  switch (result.kind) {
    case 'paid':
      showReceipt(result.transaction.orderReference);
      break;
    case 'cardSaved':
      reloadSavedCards();
      break;
    case 'failed':
    case 'canceled':
    case 'notStarted':
      offerToPayAgain();
      break;
    case 'pending':
    case 'unconfirmed':
      showOrderIsBeingChecked();
      break;
  }
}
```

| `result.kind` | Meaning | What the app does |
|---|---|---|
| `paid` | Hesabe confirms the payment. | Show the receipt. |
| `cardSaved` | Hesabe stored the card and charged nothing. | Reload the saved cards. |
| `failed` | Hesabe recorded the attempt and it did not go through. | Offer to pay again with a new session. |
| `pending` | Hesabe has the payment and has not settled it. | Do not charge again. Check later. |
| `canceled` | The customer closed the payment and Hesabe has no transaction. | Nothing was charged. |
| `unconfirmed` | The flow ended and Hesabe could not be asked, or has no transaction yet. | The customer may have been charged. Check from your server. |
| `notStarted` | The session was refused, or the first page never showed. | Nothing was charged. Create a new session. |

`paid`, `cardSaved`, `failed` and `pending` carry `result.transaction`, a
`HesabeTransaction`, Hesabe's record of the payment:

| Property | What it holds |
|---|---|
| `status` | Hesabe's status word: `SUCCESSFUL`, `FAILED`, or `AUTHORIZED` for a saved card. |
| `amount` | The amount with three decimals, as Hesabe writes it. |
| `orderReference` | The `orderReferenceNumber` your server sent. |
| `token` | The session token. |
| `paymentID`, `transactionID` | Hesabe's ids for the payment. |
| `trackID`, `terminal` | The gateway's track id and terminal. |
| `authCode` | The bank's authorisation code, when Hesabe reports one. |
| `paymentType` | Hesabe's name for the method used, for example `KNET`. |
| `cardType`, `maskedCard` | The card scheme and the masked number, when Hesabe reports them. |
| `datetime` | Kuwait time (UTC+3) with no zone, as Hesabe writes it. |
| `rawJSON` | The whole record as indented JSON. |

Every property but `status` is `undefined` when Hesabe sent nothing for it.

`rawJSON` includes the customer's name, email and mobile number as your server sent them
to Hesabe. Keep it out of logs and off the screens your customers see.

`unconfirmed` and `notStarted` carry `result.error`, a `HesabeError`. Its `kind` is
`configuration`, `connection`, `rejected` or `noTransaction`, its `detail` is the reason,
and its `message` is a sentence that can be shown.

A session is single use. After any result except `notStarted`, the next attempt needs a
new session from your server.

## Step 6. Confirm the payment on your server

The result in the app is for the screen. It travelled through the customer's device, so
it does not release an order. Your server asks Hesabe itself, with your keys:

1. When it creates the session, your server stores the `token` with the order.
2. When the app reports a result, or when Hesabe's webhook arrives, your server looks the
   payment up by that token with the Transaction Enquiry API:
   `GET https://api.hesabe.com/api/transaction/<token>`, with the `accessCode` header.
3. The order is paid when Hesabe's record says `SUCCESSFUL` and its amount and order
   reference are the order's.

A session nobody has paid has no transaction, and Hesabe answers "not found".

The demo's server answers the app like this, and the demo shows the two answers side by
side:

```http
POST /payments/confirm
{"token": "842217..."}

200 OK
{"paid": true, "status": "SUCCESSFUL", "transaction": {...}}
```

Check: after a sandbox payment, your server's lookup and the SDK's result agree.

## Use cases

Each snippet shows the sheet with the props that matter for the case. `handle` is the
function from Step 5. Set `session` back to `null` in it or beside it, as in Step 4.

### Let the customer choose a method

Pass several methods. The sheet shows a list of those enabled on your account, drawn in
React Native, each with Hesabe's logo, then opens the chosen one.

```tsx
<HesabeCheckoutSheet
  session={session}
  configuration={configuration}
  methods={[PaymentMethod.knet, PaymentMethod.card, PaymentMethod.amex]}
  onResult={handle}
/>
```

A method that is not enabled on the account is left out of the list. If only one of them
is enabled the sheet opens it directly, and if none is the sheet reports `notStarted`.
Closing the list reports `canceled`.

### Open one method directly

Pass one method. The sheet skips the list and opens that method: `[PaymentMethod.knet]`
goes straight to KNET's page.

```tsx
<HesabeCheckoutSheet
  session={session}
  configuration={configuration}
  methods={[PaymentMethod.knet]}
  onResult={handle}
/>
```

A payment method is Hesabe's payment type id. `PaymentMethod.knet` is 1,
`PaymentMethod.card` is 2 and `PaymentMethod.amex` is 7. `PaymentMethod` is a number, so
any other id is passed as it is: `18`. Google Pay, type 16, is not part of this SDK: the
method list never offers it. On Android the list never offers the Apple Pay types, 9 to
14, either.

### Take a card in Hesabe's card form

Pass `[PaymentMethod.card]`, or let the customer pick the card in the method list. The
sheet shows Hesabe's embedded card form under your app's own title bar: the card fields
and a pay button, with 3-D Secure in the same sheet.

```tsx
<HesabeCheckoutSheet
  session={session}
  configuration={configuration}
  methods={[PaymentMethod.card]}
  onResult={handle}
/>
```

Hesabe has one card type per card gateway: 2 is Visa and Mastercard through MPGS, and 5
is the same cards through CyberSource. Which one an account has is Hesabe's setting, so
`PaymentMethod.card` means Visa and Mastercard on either, and `PaymentMethod.amex` stands
for types 7 and 8 the same way. Pass `PaymentMethod.card` and build nothing on the
gateway's id.

The form needs the Direct Method on your account. Without it, and for American Express
until the form lists it for your account, the sheet opens Hesabe's payment page for the
card instead.

### Use Hesabe's hosted payment page

Pass no methods. The sheet opens Hesabe's Indirect Method page, where the customer
chooses among every method enabled on your account.

```tsx
<HesabeCheckoutSheet session={session} configuration={configuration} onResult={handle} />
```

### Add the Apple Pay button

The button is for iOS. On Android `HesabeApplePayButton` draws nothing, so one screen
serves both platforms.

Apple Pay through Hesabe starts from a web page on a domain registered with Apple, and
WebKit refuses to start it from a page inside the app. So the button is WebKit's own
Apple Pay button, drawn by a small hosted page in a web view the size of the button. You
host that page. It is the same file for every payment and holds no keys.

Set it up once:

1. Ask Hesabe to enable Apple Pay on your account (support@hesabe.com), and ask which
   Apple Pay payment types it has: `11` is KNET debit, `13` is KNET international, `9` is
   MPGS.
2. Email itsupport@hesabe.com with the domain that will serve the button page. Hesabe
   sends back a domain association file. Serve it as plain text at
   `https://your-domain.com/.well-known/apple-developer-merchantid-domain-association.txt`,
   and only then tell Hesabe to verify. A verification that runs before the file is live
   fails silently.
3. Copy [`hosting/apple-pay.html`](../hosting/apple-pay.html) to that domain. Any static
   host works. Use the exact host you registered: if you registered the apex, do not use
   `www`.
4. Give the page's address to the SDK, in the configuration from Step 3:

```ts
const configuration: HesabeConfiguration = {
  environment: 'production',
  returnURLs: new ReturnURLs('https://example.com/hesabe/return'),
  merchantDisplayName: 'Example Store',
  applePayPageURL: 'https://example.com/apple-pay.html',
};
```

Then place the button in your own screen, with a session from Step 2. The button needs
its session from the start, so draw it once your server has answered:

```tsx
<HesabeApplePayButton
  session={applePaySession}
  configuration={configuration}
  method={PaymentMethod.applePayKNETDebit}
  buttonType="buy"
  buttonStyle="automatic"
  cornerRadius={8}
  onResult={(result) => handle(result)}
/>
```

- `method` is the Apple Pay payment type on your account. KNET debit, `11`, when left
  out.
- `buttonType` is the wording: `plain`, `buy`, `check-out`, `book`, `subscribe`, `donate`
  or `order`. `buttonStyle` is `automatic`, `black`, `white` or `white-outline`.
- `cornerRadius` is 8 and `height` is 50 when left out. `style` is where the button sits
  in your screen, as on every React Native view.
- The button shows a stand-in tile while the page loads, "Processing" while Hesabe
  charges, and "Try again" with the reason when it cannot start.
- Closing the Apple Pay sheet is not a result. The button stays ready.
- A payment that Hesabe is charging is reported to `onResult` even when the button has
  left the screen by then, or has been given another session. Keep the callback free of
  anything that needs the screen.
- A session is single use. Give the button a new session for the next payment: it starts
  again from its first state when the session changes. This is the demo's button:

```tsx
<HesabeApplePayButton
  key={applePayOrder.token}
  session={applePayOrder.session}
  configuration={Config.hesabe}
  method={Config.applePayMethod}
  cornerRadius={0}
  onResult={(result) => {
    show(recordOfResult(result, { kind: 'applePay' }, applePayOrder));
    setApplePayRound((round) => round + 1);
  }}
/>
```

Each Apple Pay payment type has its own registration with Apple. On a production account
in November 2026 the same domain was accepted for type `11` and refused for type `13`.
Ask Hesabe to register the domain for each type you use.

Apple Pay test cards do not work on Hesabe's sandbox at the time of writing (Hesabe,
November 2026), so test the button on production with a small amount.

This SDK's button has not been run on a device. It is type-checked with the rest of the
SDK, and the address it loads and the way it reports a payment are tested under Jest
with a stand-in for the web view. The hosted page is the iOS SDK's page, unchanged. The
iOS SDK's button took a production payment through an earlier version of that page on
1 December 2026, from before the three lines that take the button's wording, colours and
language from the app.

### Offer to save the card during a payment

Saved cards belong to a Hesabe customer, and every call that touches them needs your
keys, so they are your server's. The app shows the card form and the list.

Your server creates the Hesabe customer once per user, with
`POST api/direct-payment/customer`, and keeps the `customer_id` it returns in the user's
row:

```json
{
  "merchantCode": "842217",
  "name": "Demo Customer",
  "email": "demo.customer@example.com",
  "mobile_number": "50000001"
}
```

Hesabe refuses a second customer with the same email or mobile number.

To offer saving, your server puts the customer on the session. These three fields join
the payload from Step 2:

```json
{
  "saveCard": true,
  "customer_id": 4026,
  "version": "3.0"
}
```

The app presents the session as before. The card form then shows "I agree that my card
details will be securely saved". A customer who agrees and pays gets `paid`, and the card
is in your server's list afterwards.

### Save a card without a charge

Your server creates the same session with amount `"0.000"`. The form's button reads "Save
Card", nothing is charged, and the SDK reports `cardSaved`. The session decides what the
sheet shows, so the app passes no methods:

```tsx
const session = new HesabeSession(zeroAmountDataFromYourServer);
const result = await sheet.current?.present(session);
if (result?.kind === 'cardSaved') reloadSavedCards();
```

The form refuses a card the customer has already saved: "This card is already saved.
Please use your saved card to proceed."

| Saving while paying | Saving without a charge | The result | The card in the demo's list |
|---|---|---|---|
| <img src="images/card-form-consent.png" width="190" alt="The card form with the consent line"> | <img src="images/save-card-form.png" width="190" alt="The card form with a Save Card button"> | <img src="images/result-card-saved.png" width="190" alt="The demo's result for a saved card"> | <img src="images/saved-cards.png" width="190" alt="The demo's saved cards"> |

### List, charge and remove saved cards

| What happens | Who does it | Hesabe call |
|---|---|---|
| List the customer's cards | Your server | `GET api/direct-payment/cards` |
| Pay with a saved card | Your server | `POST api/direct-payment/charge-card` |
| Remove a card | Your server | `DELETE api/direct-payment/cards/{cardId}` |

`HesabeSavedCard.fromJSON` reads each entry of Hesabe's `cards` list unchanged, so your
server can pass the list through:

```ts
// `entries` is the `cards` array of your server's answer.
const cards: HesabeSavedCard[] = [];
for (const entry of entries) {
  const card = HesabeSavedCard.fromJSON(entry);
  if (card) cards.push(card);
}
cards[0]?.displayName; // Mastercard •••• 0008
```

A card has an `id`, a `displayName`, a `brand`, the `lastFour` digits and an `expiry`
such as `01/39`.

To pay with a saved card, the app sends the card's `id` to your server, and your server
charges it. This is the demo's charge, in the place of your server:

```ts
// With the customer on the charge, Hesabe refuses a card saved by anyone else.
// Sent once and never again: Hesabe has no idempotency keys, so a retry is a
// second charge.
const answer = await send('POST', 'api/direct-payment/charge-card', {
  card_id: card.id,
  amount,
  customer_id: customer,
  order_reference: reference,
});
```

A charge has no page and no 3-D Secure: Hesabe authenticated the card when it was saved.
The answer to your server is the result, `CAPTURED` when paid, so there is nothing for
the SDK to confirm. Ask the customer before charging: the demo asks "Pay KWD 0.250 with
Mastercard •••• 0008?".

Before removing a card, your server checks that it belongs to the signed-in customer:
Hesabe's call takes any card id of the merchant. The saved-card calls allow 30 a minute.

### Show a result screen

The SDK's own confirmation is one line in the sheet: "Payment complete", "Card saved" or
"Payment not completed". The screen after it is yours. The demo's result screen shows
what a customer and a support agent need, and where each row comes from:

| Row | Source |
|---|---|
| Amount | `transaction.amount` |
| Method, with Hesabe's logo | `transaction.paymentType`, `HesabeMethodLogo` |
| Card | `transaction.maskedCard` |
| Order reference | `transaction.orderReference` |
| Payment ID, Transaction ID | `transaction.paymentID`, `transaction.transactionID` |
| Payment token | The `token` your server returned with the session |
| Date and time | `transaction.datetime` |
| Status | `transaction.status` |
| Auth code | `transaction.authCode` |
| Track ID, Terminal | `transaction.trackID`, `transaction.terminal` |
| What the SDK reported | The `PaymentResult` |
| What the server confirmed | Your server's own lookup, from Step 6 |
| Raw response | `transaction.rawJSON`, for a developer build |

| Paid | Bank details and verification | Canceled |
|---|---|---|
| <img src="images/result-paid.png" width="210" alt="A paid result"> | <img src="images/result-verification.png" width="210" alt="Bank and gateway details, and the SDK's answer beside the server's"> | <img src="images/result-canceled.png" width="210" alt="A canceled payment with no transaction at Hesabe"> |

Show amounts as Hesabe reports them. Do not compute them on the device.

### Let the customer pay again after a failed payment

`failed` means Hesabe recorded the attempt and nothing was charged. The session is spent,
so "Try again" asks your server for a new one and presents it. This is how the demo
starts every payment, and how it starts one again:

```ts
const start = (flow: Flow): void => {
  setBusy({ kind: 'paying', flow });
  void (async () => {
    try {
      // "Add a card" is a session with amount 0.000: the sheet shows the card
      // form and saves the card.
      const order =
        flow.kind === 'addCard'
          ? await server.createCardSession()
          : await server.createSession(quantity, offersCardSaving);
      attempt.current = { order, flow };
      setSheetMethods(Flow.methods(flow));
      setSheetSession(order.session);
    } catch (error) {
      setBusy(undefined);
      fail('Could not start the payment', error, () => start(flow));
    }
  })();
};
```

`server` stands in for your server in the demo. The spinner stays on the button from the
tap until the payment has a result, so a payment cannot be started twice.

### Check a payment that is pending or unconfirmed

`pending` and `unconfirmed` mean the customer may have been charged. Do not offer to pay
again. Offer "Check status again", which asks Hesabe by the session token:

```ts
const result = await new HesabeClient(Config.environment).settle(token, {
  afterReturn: false,
});
// Still open: `recoverPayments()` asks again at the next launch.
if (result.kind !== 'pending' && result.kind !== 'unconfirmed') {
  await HesabePendingPayments.resolve(token);
}
```

The SDK kept the token of a `pending` or `unconfirmed` payment for `recoverPayments()`.
`HesabePendingPayments.resolve` drops it once your own lookup has settled the payment.
Without that line, `recoverPayments()` reports the same payment again at the next launch.

Then have your server confirm it, as in Step 6. Your server is also where a payment that
stays unconfirmed is settled, from the webhook or a later lookup.

### Settle payments the app never saw finish

A customer can pay in a banking app and never come back, and Android or iOS can close the
app during 3-D Secure. The SDK writes each session token down before the payment page
opens. Call this once at launch:

```ts
const settled = await new HesabeClient(Config.environment).recoverPayments();
```

It returns the payments that have since been paid, saved or failed, each once. Show them
as results and have your server confirm them.

### Show Arabic, or your own wording

The few words the SDK shows itself are in `HesabeStrings`. `HesabeStrings.automatic`, the
default, is Arabic when the device's first language is Arabic and English otherwise, and
Hesabe's card form is asked for the same language. With Arabic strings the sheet is laid
out right to left. To change a text, start from a language and replace it:

```tsx
const strings: HesabeStrings = {
  ...HesabeStrings.english,
  paid: 'Thank you. Your order is on its way.',
};

<HesabeCheckoutSheet
  session={session}
  configuration={configuration}
  strings={strings}
  onResult={handle}
/>;
```

`HesabeApplePayButton` takes the same `strings` prop.

### Show Hesabe's logos in your own screens

The method list draws Hesabe's own logo for each method on a white badge, so it reads the
same in light and dark mode. Your own buttons and rows can use the same badge:

```tsx
<HesabeMethodLogo method={PaymentMethod.knet} />
```

`await HesabeLogos.fetch(PaymentMethod.knet)` answers `true` when Hesabe has a logo for
the method, and `HesabeLogos.badgeSize` is the badge's size in points.

The logos are fetched once from Hesabe's assets bucket,
`hesabe-assets-ir.s3.eu-west-1.amazonaws.com`, by payment type id, and kept by React
Native's image cache. A method Hesabe has no logo for shows its name alone. Where an app
or a network allows only named hosts, allow that host too.

### Draw every screen yourself

The core entry point has no React component. It reads a session, builds the page
addresses and asks Hesabe for the outcome:

```ts
import { HesabeClient, PaymentMethod } from '@hesabe-pay/react-native/core';

const client = new HesabeClient('sandbox');
const details = await client.details(session); // token, amount, enabled methods
const methods = details.offered([PaymentMethod.knet, PaymentMethod.card]);
const page = client.paymentURL(session, PaymentMethod.knet);

// Load `page` in your own web view. When it navigates to one of your return URLs:
const result = await client.settle(details.token, { afterReturn: true });
```

The checkout sheet does a number of things around that web view which your own screen
then has to do: [How it works](HOW-IT-WORKS.md#what-the-web-view-has-to-do) lists them.
Keep `details.token` until the payment is settled. `recoverPayments()` covers only the
payments the SDK's own sheet and button started.

The core still imports `@react-native-async-storage/async-storage`, for the tokens of
payments in flight. It imports no web view and nothing from `react`.

## Test on the sandbox

| Method | Test card | Expiry | Code | Result |
|---|---|---|---|---|
| KNET | `8888880000000001` | `09/30` | PIN `1234` | Paid |
| Visa or Mastercard | `5123450000000008` | `01/39` | `100` | Paid |

- KNET's sandbox page asks for the card, then shows a Confirm step.
- After the card form's pay button the sandbox shows a 3-D Secure emulator page, "ACS
  Emulator for 3DS V2". Its default result, "(Y) Authentication/Account Verification
  Successful", goes on to the payment when you tap Submit (December 2026).
- A sandbox session is paid on `sandbox.hesabe.com` only, and a production session on
  `api.hesabe.com` only.
- Apple Pay is tested on production. See
  [Add the Apple Pay button](#add-the-apple-pay-button).

## Go live

1. Your server creates sessions on `https://api.hesabe.com` with your production keys.
2. The app's configuration says `environment: 'production'`.
3. `returnURLs` in the app match the `responseUrl` and `failureUrl` your server sends.
4. Your server confirms every payment before it releases the order.
5. No merchant key is in the app. The demo's `SandboxMerchantServer.ts` is not in it
   either.
6. For Apple Pay: the button page is live on the registered domain, and
   `applePayPageURL` points at it.
7. The SDK keeps the tokens of payments in flight in AsyncStorage, under the key
   `com.hesabe.sdk.pendingPayments`. If your app clears AsyncStorage, at sign-out for
   example, call `recoverPayments()` first or leave that key in place.
8. On Android, opening a payment removes the cookies and clears the cache of every web
   view in the app. If a web view of yours keeps a login in cookies, it signs in again
   afterwards. The gateway's cookies stay until the next payment opens, and
   `localStorage` is not cleared. On iOS the payment has a store of its own that goes
   with it. [How it works](HOW-IT-WORKS.md#what-the-web-view-keeps) has the table.

## Run the demo

The demo is this guide as a complete app: one product, a quantity, the checkout sheet
four ways, saved cards, a result screen for every payment, a payment history, and the
Apple Pay button on iOS. It is an Expo app in [`example/`](../example):

```sh
cd example
npm install
npx expo run:android
```

`npx expo run:ios` runs it on an iOS simulator. The first run generates the native
project and builds it, so it needs the Android SDK with JDK 17, or Xcode. Expo SDK 58,
which the demo is on, built with Xcode 26.6 and did not build with Xcode 26.3. There is
no server to start.

The demo runs the SDK from `src/`, one folder up: `example/metro.config.js` points Metro
there. An app of your own needs none of that.

What the app is told is in one file, [`example/src/Config.ts`](../example/src/Config.ts):
the environment, the return URL, the Apple Pay page and the price it shows.

A demo that runs by itself has no server to keep the keys on. One file,
[`SandboxMerchantServer.ts`](../example/src/SandboxMerchantServer.ts), does a server's
work inside the app with Hesabe's published sandbox keys. It is fixed to the sandbox and
is not part of the SDK. Do not ship it and do not copy it into an app: anything bundled
into an app can be read out of it. Each of its functions is one endpoint of the server
you build:

| The app calls | It sends | Your server answers |
|---|---|---|
| `POST /payments/session` | `{"quantity": 2, "saveCard": false}` | `{"data": "9e5a960d...", "token": "842217...", "reference": "RN-1795564800000", "amount": "0.500"}` |
| `POST /payments/confirm` | `{"token": "842217..."}` | `{"paid": true, "status": "SUCCESSFUL", "transaction": {...}}` |
| `POST /cards/session` | `{}` | The same answer as `/payments/session`, with amount `"0.000"`. |
| `GET /cards` | | `{"cards": [...]}`, Hesabe's list unchanged. |
| `POST /cards/charge` | `{"cardId": 2001, "quantity": 2}` | `{"paid": true, "status": "CAPTURED", "amount": "0.500", "reference": "RN-1795564800001"}` |
| `POST /cards/remove` | `{"cardId": 2001}` | `{"removed": true}` |

The paths are yours to name. Your server takes the customer from its own login, never
from a value the app sends.

## If something goes wrong

- `notStarted` with a `rejected` error, "Failed to decrypt data parameter": the string is
  not a session's `response.data`.
- `notStarted` with a `rejected` error, "Checkout session not found or already
  processed": the session was paid already. A session is single use.
- `notStarted` with a `configuration` error, "none of the requested payment methods is
  enabled for this session": the methods you passed are not enabled on the account. Ask
  Hesabe to enable them. On Android an Apple Pay type is never offered.
- `notStarted` with a `configuration` error, "the checkout sheet is already presenting a
  payment": `present` was called while a payment was on screen.
- `new HesabeSession(...)` throws: the string is not the `response.data` of Hesabe's
  Checkout API answer.
- The sheet stays on your own return page: `returnURLs` does not match the `responseUrl`
  your server sent.
- `notStarted` with a `rejected` error, "the payment page answered HTTP 403": Hesabe
  refused to serve the card form. It is served to in-app web views only.
- `notStarted` with a `connection` error, "the payment page did not finish loading": on
  iOS the first page had not finished loading after 60 seconds.
- The card form has no "save" checkbox: the session has no `customer_id`, or `saveCard`
  is not `true`.
- The card form says "This card is already saved": charge the saved card from your server.
- Your server gets "Too Many Attempts": the saved-card calls allow 30 a minute.
- `unconfirmed` with a `noTransaction` error: the customer returned, or the page failed
  after it was shown, and Hesabe had recorded no payment within ten seconds. Look it up
  from your server.
- The Apple Pay button shows "Try again": the message beside it says why. The usual
  causes are a missing `applePayPageURL` and an Apple Pay type that is not enabled.
- The Apple Pay button does not appear on Android: it is for iOS only.
- The Apple Pay sheet shows "Payment Not Completed" without asking to confirm: the domain
  is not registered for that payment type, or it was verified before the association file
  was live.
- KNET opens and nothing happens after the bank app: the bank app did not return. The
  payment is settled at the next launch by `recoverPayments()`.
- The method list shows names without logos: the app or the network blocks
  `hesabe-assets-ir.s3.eu-west-1.amazonaws.com`.
- The app does not build after the SDK is added: the three packages from Step 1 are
  native modules. Install them in the app itself, and run `pod install` for iOS.
- npm warns about a peer dependency of `@hesabe-pay/react-native`: the app has another
  major version of one of the three packages than [Requirements](#requirements) names.
- A Jest test stops with `SyntaxError: Unexpected token 'export'` in
  `node_modules/@hesabe-pay/react-native`: Jest compiles nothing in `node_modules` until
  it is told to. [If your app has Jest tests](#if-your-app-has-jest-tests) has the line.
