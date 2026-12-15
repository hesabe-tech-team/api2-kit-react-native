# Hesabe React Native SDK: KNET, cards, saved cards and Apple Pay with no keys in the app

The SDK takes one payment session from your server and does the rest, on Android and on
iOS: it shows the payment, follows the customer through KNET, 3-D Secure or Apple Pay,
asks Hesabe how the payment ended, and returns that to your app. Cards are entered in
Hesabe's embedded card form inside the app, which can also save the card for your server
to charge later.

Your merchant keys stay on your server. The app holds the session's `data` string, which
opens one payment and cannot create another. The SDK does no encryption.

The SDK is TypeScript with no native code of its own. It stands on three packages your
app installs: `react-native-webview`, `@react-native-async-storage/async-storage` and
`react-native-safe-area-context`. The Apple Pay button is for iOS: on Android it draws
nothing. Google Pay is not part of this SDK.

`src/` is the package. [`example/`](example) is a complete Expo app that runs against the
sandbox with nothing else to start: one file in it stands in for your server.
[`hosting/apple-pay.html`](hosting/apple-pay.html) is the page behind the Apple Pay
button, the one file that is hosted.

[`docs/INTEGRATION.md`](docs/INTEGRATION.md) is the integration guide, with every use
case and its code. [`docs/HOW-IT-WORKS.md`](docs/HOW-IT-WORKS.md) explains what happens
at each step of a payment.

Status, 4 December 2026: the SDK is a port of the Hesabe iOS SDK, with the same Hesabe
calls, the same seven results and the same texts in English and Arabic. Its unit tests
are the iOS SDK's tests, written again for Jest against the same recorded answers from
Hesabe, and the sheet and the Apple Pay button are tested as components with a stand-in
for the web view. GitHub Actions type-checks, lints and tests the package on every push,
bundles and builds the example for Android and for the iOS simulator, and installs the
package from Git into a new React Native app that it then type-checks, tests and builds.

The example was driven on an Android 16 emulator against the sandbox on 4 December 2026,
on commit `0dbd58c`, the last one that changes what the SDK or the example does: a KNET
payment, a payment cancelled with Cancel and one cancelled with Android's Back button, a
card payment in the card form through 3-D Secure, a payment that saves the card, a card
saved without a charge, a charge on that saved card, removing a card, the method list and
the Indirect Method page. Each payment ended on the result screen with the server's own
confirmation beside the SDK's. The connection was also cut while the sheet read a
session: the sheet offered "Try again", and with the connection back the payment page
opened. The sheet was also run in dark mode and in Arabic. A card payment left at
3-D Secure, which the app settled as failed at its next launch, was seen on 3 December
2026 on the code committed as `f1bce7b` and has not been repeated. The screenshots in
the guides are from that day.

On 14 December 2026, the day after Hesabe turned American Express on for the sandbox
account, the example paid with it on the same emulator, on the code of tag `1.2.0`: from
the method list, in the card form, and again with a test card the gateway declines. The
server's confirmation agreed with the SDK's result both times.

On an iOS simulator in GitHub Actions (iPhone 17, iOS 26.2) the example was driven
against the sandbox on 3 December 2026, on commit `3226451`: the method list, KNET's
page opened and cancelled, and a card payment in the card form through 3-D Secure, which
the server confirmed. Each ended on the result screen. A KNET payment has not been
completed on iOS: the test driver did not get KNET's page filled that day, and two more
rounds on 4 December 2026 ended without a result. It is left for a real iPhone.

Not run: an iPhone or an iPad. On iOS, saved cards, the Indirect Method page, the
payment settled at the next launch, dark mode and Arabic have not been run either: what
these guides say about them on iOS comes from the code and from the iOS SDK. The Apple
Pay button has not been run on a device, as [Step 5](#why-the-button-is-a-web-view)
says. Also not run: American Express on iOS, a Visa or Mastercard that is declined, and
a real banking app.
[What has been run](docs/HOW-IT-WORKS.md#what-has-been-run) has every run with its
commit.

## What you need before starting

1. A Hesabe merchant account with its keys from Merchant Panel, Profile, Merchant Keys:
   merchant code, access code, secret key (32 characters), IV key (16 characters). They go
   on your server, never in the app.
2. A server endpoint that calls Hesabe's Checkout API. Step 1 describes it.
3. For cards in the embedded form and for saved cards: the Direct Method enabled on your
   account (email support@hesabe.com).
4. For the Apple Pay button, on iOS: Apple Pay enabled on your account (email
   support@hesabe.com), and a domain of yours that Hesabe has registered with Apple (email
   itsupport@hesabe.com), where you host [`hosting/apple-pay.html`](hosting/apple-pay.html).
5. React Native 0.81 or later with React 19. With Expo, SDK 58 or later: Expo SDK 54 to
   57 install `react-native-webview` 13, and the SDK asks for 14. Payments have been run
   on React Native 0.88.1 with the New Architecture and Expo SDK 58 only. The
   [integration guide](docs/INTEGRATION.md#requirements) lists what ran on which
   versions.

## Step 1. Create the session on your server

Your server sends the usual Checkout API request, encrypted with your keys, to
`POST https://api.hesabe.com/checkout` (`https://sandbox.hesabe.com/checkout` for the
sandbox). This is the payload before encryption:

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

- `paymentType` is `0`. The app chooses the method, so one session serves every method.
- `responseUrl` and `failureUrl` are the same two URLs for every payment. Nothing has to
  exist at them: the SDK ends the payment when Hesabe navigates to either, and never
  shows the page.
- `amount` is a string with exactly three decimals.

Hesabe answers with a `token` and `response.data`. Return `response.data` to the app. It
is a hex string of about 190 characters.

The endpoint your app calls is yours to shape. The app says what was ordered, never what
it costs, and gets the session back. This is the one the demo is written against:

```http
POST /payments/session
{"quantity": 2}

200 OK
{"data": "9e5a960d...", "token": "842217...", "reference": "ORDER-1001", "amount": "0.500"}
```

`data` is all the SDK takes. `token` is what your server looks the payment up by
afterwards, and `reference` and `amount` name the payment in the app.

Check: open `https://sandbox.hesabe.com/payment?data=` followed by that string in a
browser. Hesabe's payment page appears.

## Step 2. Add the package

The package is `@hesabe-pay/react-native`. It is not on npm at the time of writing, so it
is installed from this repository.

In a bare React Native app:

```sh
npm install github:hesabe-tech-team/api2-kit-react-native#1.2.0
npm install react-native-webview@14 @react-native-async-storage/async-storage@2 react-native-safe-area-context@5
cd ios && pod install
```

In an Expo app:

```sh
npm install github:hesabe-tech-team/api2-kit-react-native#1.2.0
npx expo install react-native-webview @react-native-async-storage/async-storage react-native-safe-area-context
```

| Your app installs | Version | The SDK uses it for |
|---|---|---|
| `react-native-webview` | 14 | Hesabe's payment page, the card form and the Apple Pay button. |
| `@react-native-async-storage/async-storage` | 2 | The tokens of payments in flight, kept across launches. |
| `react-native-safe-area-context` | 5 | Keeping the sheet clear of the status bar and the home indicator. |

`npx expo install` picks the versions for your Expo SDK, which on SDK 58 are these.

The package is TypeScript source. Metro compiles it with your app, and there is no
native code of its own to link and no config plugin to add. The
[integration guide](docs/INTEGRATION.md#step-1-add-the-sdk) has the details for each
kind of app.

Check: `import { HesabeCheckoutSheet } from '@hesabe-pay/react-native'` type-checks, and
the app builds for Android and for iOS.

## Step 3. Configure the SDK

```ts
import { ReturnURLs, type HesabeConfiguration } from '@hesabe-pay/react-native';

const configuration: HesabeConfiguration = {
  environment: 'sandbox',
  returnURLs: new ReturnURLs('https://example.com/hesabe/return'),
  merchantDisplayName: 'Example Store',
};
```

`returnURLs` are the `responseUrl` and `failureUrl` from Step 1. The SDK ends the payment
when Hesabe navigates to either.

## Step 4. Present the checkout

Render the sheet once, in the screen that takes payments. It draws nothing until it has a
session, and it presents when `session` becomes a session:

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

With a ref, `present` returns the result as a promise:

```tsx
const sheet = useRef<HesabeCheckoutSheetHandle>(null);

<HesabeCheckoutSheet ref={sheet} configuration={configuration} />;

const result = await sheet.current?.present(session, [
  PaymentMethod.knet,
  PaymentMethod.card,
]);
```

`methods` decides what the customer sees:

| `methods` | The customer sees |
|---|---|
| one method, `[PaymentMethod.knet]` | That method's page directly. |
| `[PaymentMethod.card]` | Hesabe's embedded card form: the card fields and a pay button, with 3-D Secure in the same sheet. |
| several, `[PaymentMethod.knet, PaymentMethod.card, PaymentMethod.amex]` | A list of those enabled on your account, drawn in React Native, each with its logo, then the chosen method. |
| none | Hesabe's Indirect Method: its own hosted page, where the customer chooses among every enabled method. |

A payment method is Hesabe's payment type id: `PaymentMethod.knet` is 1,
`PaymentMethod.card` is 2, `PaymentMethod.amex` is 7. `PaymentMethod` is a number, so any
other id is passed as it is: `18`. Google Pay, type 16, is not part of this SDK: the
method list never offers it. On Android the list never offers the Apple Pay types, 9 to
14, either.

Hesabe has one card type per card gateway: 2 is Visa and Mastercard through MPGS, and 5
is the same cards through CyberSource. Which one an account has is Hesabe's setting, so
`PaymentMethod.card` means Visa and Mastercard on either. On an account with 5 and not 2,
the sheet offers 5 for it. `PaymentMethod.amex`, type 7, stands for type 8 the same way.

The logos are Hesabe's own, fetched from Hesabe's assets bucket by payment type id
(`PaymentMethod.logoURL`) and drawn on a white badge. For your own buttons and rows,
`<HesabeMethodLogo method={PaymentMethod.knet} />` is the same badge. A method Hesabe has
no logo for shows its name alone.

The sheet is on screen as soon as it has a session. It shows a loader while it reads the
session, while the payment page opens ("Connecting to KNET…", "Opening secure card
form…") and while it asks Hesabe how the payment ended, so a tap is always answered.
A lost connection while the session is read is reported in the sheet with a "Try again"
button. The texts are in `HesabeStrings`, in English and Arabic.

The sheet is a form sheet on iOS and fills the screen on Android. The customer cannot
swipe it away. Cancel is the way out, and Android's Back button acts as Cancel, so the
end of every payment is seen and looked up.

The card form is Hesabe's page at `pay/webview`, shown in the sheet under your app's own
title bar. The card number is typed into Hesabe's page and sent by it to Hesabe: it never
passes through your app's code or your server. The sheet shows the form for a card on
every account with the Direct Method. American Express opens Hesabe's payment page until
the form lists it for the account, and so does every card on an account without the
Direct Method.

Check: on the sandbox, pay with KNET test card `8888880000000001`, expiry `09/30`, PIN
`1234`. The sheet shows "Payment complete" and reports `paid`. Then pay with
`[PaymentMethod.card]` and test card `5123450000000008`, expiry `01/39`, security code
`100`. The sandbox shows a 3-D Secure emulator page: tap Submit. The card is paid in the
form and the sheet reports `paid`.

### The seven results

| `result.kind` | Meaning | What the app does |
|---|---|---|
| `paid` | Hesabe confirms the payment. | Show the receipt. |
| `cardSaved` | Hesabe stored the card and charged nothing. See Step 6. | Reload the saved cards. |
| `failed` | Hesabe recorded the attempt and it did not go through. | Offer to pay again with a new session. |
| `pending` | Hesabe has the payment and has not settled it. | Do not charge again. Check later. |
| `canceled` | The customer closed the payment and Hesabe has no transaction. | Nothing was charged. |
| `unconfirmed` | The flow ended and Hesabe could not be asked, or has no transaction yet. | The customer may have been charged. Check from your server. |
| `notStarted` | The session was refused, or the first page never showed. | Nothing was charged. Create a new session. |

`paid`, `cardSaved`, `failed` and `pending` carry Hesabe's record of the payment as
`result.transaction`, a `HesabeTransaction`: the status, amount, order reference, payment
and transaction ids, track id, terminal, authorisation code and Hesabe's own date. Its
`rawJSON` is the whole record for a developer to read. It includes the customer's name,
email and mobile number, so keep it out of logs. `unconfirmed` and `notStarted` carry
`result.error`, a `HesabeError` with a `kind`, a `detail` and a `message` that can be
shown.

## Step 5. Add the Apple Pay button

The button is for iOS. On Android `HesabeApplePayButton` draws nothing, so the same
screen serves both platforms. The button needs its session from the start, so draw it
once your server has answered.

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

Give the configuration from Step 3 the address of the hosted button page:

```ts
const configuration: HesabeConfiguration = {
  environment: 'production',
  returnURLs: new ReturnURLs('https://example.com/hesabe/return'),
  merchantDisplayName: 'Example Store',
  applePayPageURL: 'https://example.com/apple-pay.html',
};
```

- `method` is the Apple Pay payment type on your account: `11` KNET debit, `13` KNET
  international, `9` MPGS.
- `buttonType` is the wording (`plain`, `buy`, `check-out`, `book`, `subscribe`, `donate`,
  `order`). `buttonStyle` is `automatic`, `black`, `white` or `white-outline`. `style` is
  where the button sits in your screen, as on every React Native view.
- Closing the Apple Pay sheet is not a result. The button stays ready.
- Apple Pay is tested on production with a small amount: Apple Pay test cards do not work
  on Hesabe's sandbox at the time of writing (Hesabe, November 2026).

### Why the button is a web view

Apple Pay through Hesabe starts from a web page on a domain registered with Apple, and
WebKit refuses to start it from a page inside the app. So the button is WebKit's own
Apple Pay button, drawn by [`hosting/apple-pay.html`](hosting/apple-pay.html) in a web
view the size of the button. The page is the same file for every payment and holds no
keys. The payment's settings travel in the URL fragment, which browsers never send to a
server.

You host the page, on the domain Hesabe registered with Apple for your account. Each
Apple Pay payment type has its own registration: on a production account in November
2026 the same domain was accepted for type `11` and refused for type `13`.

This SDK's button has not been run on a device. It is type-checked with the rest of the
SDK, and the address it loads and the way it reports a payment are tested under Jest
with a stand-in for the web view. The hosted page is the iOS SDK's page, unchanged. The
iOS SDK's button took a production payment through an earlier version of that page on
1 December 2026, from before the three lines that take the button's wording, colours and
language from the app.

## Step 6. Save cards and charge them later

Saved cards belong to a Hesabe customer, and every call that touches them needs your
keys, so they are your server's. The app shows the card form and the list.

| What happens | Who does it | Hesabe call |
|---|---|---|
| Create the customer, once per user | Your server | `POST api/direct-payment/customer` |
| Offer to save the card during a payment | Your server, in the session | `POST checkout` with `saveCard` and `customer_id` |
| Save a card without a charge | Your server, in the session | `POST checkout` with amount `0.000`, `saveCard` and `customer_id` |
| Enter the card | The SDK | Hesabe's card form |
| List the customer's cards | Your server | `GET api/direct-payment/cards` |
| Pay with a saved card | Your server | `POST api/direct-payment/charge-card` |
| Remove a card | Your server | `DELETE api/direct-payment/cards/{cardId}` |

### On your server

A session that offers to save the card carries the customer. These three fields join the
payload from Step 1, and `version` becomes `"3.0"`:

```json
{
  "saveCard": true,
  "customer_id": 4026,
  "version": "3.0"
}
```

The card form then shows "I agree that my card details will be securely saved". With
amount `"0.000"` the form's button reads "Save Card", nothing is charged, and the SDK
reports `cardSaved`.

[`SandboxMerchantServer.ts`](example/src/SandboxMerchantServer.ts) in the demo makes each
of these calls, in the place of your server. This is its saved-card charge:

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
The answer to your server is the result, `CAPTURED` when paid.

### In the app

Add a card with the same sheet. The session decides what the sheet shows:

```tsx
const session = new HesabeSession(zeroAmountDataFromYourServer);
const result = await sheet.current?.present(session);
if (result?.kind === 'cardSaved') reloadSavedCards();
```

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

To pay with a saved card, the app sends its `id` to your server, and your server charges
it. The card form does not list saved cards in an app, and it refuses a card the customer
has already saved: "This card is already saved. Please use your saved card to proceed."

Check: on the sandbox, add card `5123450000000008`. The sheet shows "Card saved", your
server's list has one card, and a charge of `0.750` on it answers `CAPTURED`.

## Step 7. Settle payments the app never saw finish

A customer can pay in a banking app and never come back, and Android or iOS can close the
app during 3-D Secure. The SDK writes each session token down before the payment page
opens. Call this once at launch:

```ts
const settled = await new HesabeClient('sandbox').recoverPayments();
```

It returns the payments that have since been paid, saved or failed.

## Run the demo

The demo is the integration above as a complete app: one product, a quantity, the
checkout sheet four ways, saved cards, and the Apple Pay button on iOS. It is an Expo app
in [`example/`](example):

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
there. An app of your own needs none of that. It installs the package as in Step 2.

### The keys in the demo are for the sandbox only

A demo that runs by itself has no server to keep the keys on, so
[`SandboxMerchantServer.ts`](example/src/SandboxMerchantServer.ts) does a server's work
inside the app: it holds Hesabe's published sandbox keys, encrypts with them and calls
`https://sandbox.hesabe.com`. It is fixed to the sandbox and it is not part of the SDK.
`src/` holds no keys and no encryption.

Do not ship that file and do not copy it into an app. Anything bundled into an app can be
read out of it, so keys in an app are keys anyone can use: to create sessions for any
amount, to read your transactions and to charge your customers' saved cards. In a live
app the merchant keys and that code are on your server, and each of the file's functions
is one endpoint the app calls over HTTPS:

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

### What the demo shows

- The stand-in server holds the price. The app sends a quantity and receives a session.
- A pay button shows a spinner from the tap until the payment has a result, and nothing
  else can be started meanwhile.
- "Indirect Method" opens Hesabe's hosted payment page, where the customer chooses the
  method.
- The pay buttons, the saved cards and the result screen show Hesabe's logo for the
  method, with `HesabeMethodLogo`.
- Every payment ends on a result screen: the status, Hesabe's details of the payment,
  what the SDK reported beside what the server confirmed with Hesabe, and Hesabe's
  answers as JSON with a Copy button. Only the server's answer may release an order.
- A failed payment offers "Try again", which takes a new session. A pending or
  unconfirmed one offers "Check status again".
- "Payment history" keeps the last 50 results on the device and reopens any of them.
- "Offer to save the card" puts the demo's customer on the session. "Add a card" saves one
  without a charge. Tapping a saved card asks "Pay KWD 0.250 with Mastercard •••• 0008?",
  then the server charges it. Edit shows a Remove button on each card, which removes it
  after a confirmation. The demo creates one Hesabe customer and remembers it on the
  device.
- A payment the app never saw finish is settled at the next launch and opens as a
  result.
- What the app is told is in `example/src/Config.ts`: the return URL, the Apple Pay page
  and the price it shows.

## How the SDK works

| File | What it does |
|---|---|
| `src/core/HesabeSession.ts` | Holds the session's `data`. Unwraps an embedded session. |
| `src/core/HesabeClient.ts` | The keyless calls: session details, payment page and card form addresses, outcome. |
| `src/core/HesabeTransaction.ts` | A payment as Hesabe recorded it, and the seven results. |
| `src/ui/HesabeCheckoutSheet.tsx` | Reads the session, shows the method list, the card form or the page, settles the result. |
| `src/ui/HesabeLogos.tsx` | Hesabe's logo for each method, fetched once and drawn on a badge, for the method list and for your own screens. |
| `src/ui/PaymentWebView.tsx` | Hesabe's page or card form in a web view: bank app hand-off, 3-D Secure popups, return detection. |
| `src/ui/StatusView.tsx` | What the sheet shows between pages: a loader with a line of text, the settled result, a failure with "Try again". |
| `src/core/HesabeSavedCard.ts` | One saved card as Hesabe lists it, for your server to pass through. |
| `src/ui/HesabeApplePayButton.tsx` | The Apple Pay button and its loading, processing and retry states. iOS only. |
| `src/core/HesabePendingPayments.ts` | The tokens of payments in flight, kept across launches. |

The package has two entry points. `@hesabe-pay/react-native` has the sheet, the Apple Pay
button and everything in the core. `@hesabe-pay/react-native/core` is the core alone,
with no React component in it, for an app that draws every screen itself.

The Hesabe calls. They are the calls the iOS SDK makes:

| Call | Answer |
|---|---|
| `GET api/checkout-details?data=<data>` | The session's token, amount, currency and enabled payment types. |
| `GET payment?data=<data>` | Hesabe's page with every method. |
| `GET payment?data=<data>&paymentType=1` | A redirect straight to KNET. |
| `GET pay/webview?data=<data>&locale=en` | The embedded card form. HTTP 403 to a client that is not an in-app web view. |
| `GET api/transaction/enquire/<token>` | The transaction once one exists; 404 "Transaction not found" before. `SUCCESSFUL` when paid, `FAILED` when declined, `AUTHORIZED` with amount `0.000` for a saved card. |

This SDK made each of these calls from the Android emulator on 4 December 2026, on
commit `0dbd58c`, and got these answers, with two exceptions. The HTTP 403 was the answer
to a command-line client. The `FAILED` was read on 3 December 2026, from a card payment
left at 3-D Secure, not from a declined card.

### Things that matter

- The result comes from `api/transaction/enquire`, never from the redirect. Reaching
  `responseUrl` proves nothing, and the Apple Pay sheet says "Done" before Hesabe answers.
- The result is for the screen. Release the order from your server, which asks Hesabe's
  Transaction Enquiry itself or acts on the webhook by looking the payment up.
- A session is single use. After any result except `notStarted`, the next attempt needs
  a new session.
- Send `response.data` to the app, not `token`. The payment page does not open with the
  token.
- Hesabe serves the card form to in-app web views only. On iOS the SDK asks for the
  mobile page, because an iPad web view asks for desktop pages by default and gets HTTP
  403.
- The card form works with the plain session from Step 1. `channel` and `paymentType` 2
  are not needed for it.
- The card gateway behind the form is Hesabe's setting, and it can change: the sandbox's
  moved from MPGS to CyberSource between 17 and 26 November 2026, and was MPGS again on
  3 December 2026. The SDK reads it from the session, so pass `PaymentMethod.card` and
  build nothing on the gateway's id.
- A saved-card charge is one request with no page. Your server sends it once and never
  retries it: Hesabe has no idempotency keys.
- The SDK injects no script into its web views. WebKit turns Apple Pay off in a web view
  the app has injected script into.
- On Android, opening a payment removes the cookies and clears the cache of every web
  view in the app: `react-native-webview` has no separate store for one web view there.
  A web view of yours that keeps a login in cookies signs in again afterwards. The
  gateway's cookies then stay until the next payment opens, and `localStorage` is not
  cleared. On iOS the payment has a store of its own, in memory, that goes with it.
  [How it works](docs/HOW-IT-WORKS.md#what-the-web-view-keeps) has the table.
- Amounts are shown as Hesabe reports them, never computed on the device.
- The logos come from `hesabe-assets-ir.s3.eu-west-1.amazonaws.com`, a host other than
  the gateway. Where an app or a network allows only named hosts, the list shows the
  names alone until that host is allowed.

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
- KNET opens and nothing happens after the bank app: the bank app did not return. The
  payment is settled by Step 7 at the next launch.
- The app does not build after the SDK is added: the three packages from Step 2 are
  native modules. Install them in the app itself, and run `pod install` for iOS.
- npm warns about a peer dependency of `@hesabe-pay/react-native`: the app has another
  major version of one of the three packages than the table in Step 2 names.
- A Jest test stops with `SyntaxError: Unexpected token 'export'` in
  `node_modules/@hesabe-pay/react-native`: Jest compiles nothing in `node_modules` until
  it is told to.
  [If your app has Jest tests](docs/INTEGRATION.md#if-your-app-has-jest-tests) has the
  line.

## Licence

MIT
