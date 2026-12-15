# Hesabe React Native SDK: how it works

The SDK takes one payment session from your server and does the rest on the device: it
shows the payment, follows the customer through KNET, 3-D Secure or Apple Pay, asks
Hesabe how the payment ended, and returns that to your app.

This page explains what happens at each step and why it is built that way. The
[integration guide](INTEGRATION.md) has the steps and the code.

The SDK is a port of the Hesabe iOS SDK to TypeScript, for Android and iOS. It makes the
same Hesabe calls, decides the result by the same table and shows the same texts. Where
React Native or Android makes it behave differently from the iOS SDK, this page says so.

## A session, not a key

Hesabe's APIs are called with a merchant's access code, secret key and IV key. Anything
bundled into an app can be read out of it, so keys in an app are keys anyone can use: to
create sessions for any amount, to read the merchant's transactions and to charge its
customers' saved cards.

So the SDK is built on a session. Your server creates it with the Checkout API and sends
the app one string, `response.data`. That string opens one payment and cannot create
another.

| | Your server | The app and the SDK | Hesabe |
|---|---|---|---|
| Merchant keys | Holds them. | Never sees them. | Issued them. |
| The price | Computes it. | Sends what was ordered, never what it costs. | Charges what the session says. |
| The session's `data` | Receives it from Hesabe. | Holds it for one payment. | Created it. |
| The session's `token` | Stores it with the order. | Reads it from the session, to ask for the outcome. | Records the payment under it. |
| The card number | Never sees it. | Never sees it: it is typed into Hesabe's page. | Receives it. |
| The result | Confirms it with its keys before releasing the order. | Shows it to the customer. | Is the source of it. |

The SDK contains no encryption. Everything it sends to Hesabe is the session's `data`
or the session's token.

## A payment, step by step

```text
Customer        App and SDK                Your server              Hesabe
   |  taps Pay      |                           |                      |
   |--------------->|  POST /payments/session   |                      |
   |                |-------------------------->|  POST /checkout      |
   |                |                           |--------------------->|
   |                |                           |  token, data         |
   |                |  data                     |<---------------------|
   |                |<--------------------------|                      |
   |                |  GET api/checkout-details?data=                  |
   |                |------------------------------------------------->|
   |                |  token, amount, enabled methods                  |
   |                |<-------------------------------------------------|
   |  method list   |                           |                      |
   |<---------------|                           |                      |
   |  chooses KNET  |  GET payment?data=&paymentType=1                 |
   |--------------->|------------------------------------------------->|
   |  KNET's page, in the sheet                                        |
   |<------------------------------------------------------------------|
   |  pays          |                           |                      |
   |------------------------------------------------------------------>|
   |                |  navigation to responseUrl, ended by the SDK     |
   |                |<-------------------------------------------------|
   |                |  GET api/transaction/enquire/<token>             |
   |                |------------------------------------------------->|
   |                |  SUCCESSFUL                                      |
   |                |<-------------------------------------------------|
   |  "Payment      |  POST /payments/confirm   |                      |
   |   complete"    |-------------------------->|  GET api/transaction/<token>
   |<---------------|                           |--------------------->|
   |                |  paid                     |  SUCCESSFUL          |
   |  receipt       |<--------------------------|<---------------------|
   |<---------------|                           |                      |
```

1. The app asks your server for a session. It sends what was ordered.
2. Your server computes the amount, calls `POST /checkout` with `paymentType` `0`, stores
   the `token` with the order and returns `response.data` to the app.
3. The app gives the session to the checkout sheet. The sheet is on screen at once, with
   a loader.
4. The SDK reads the session with `GET api/checkout-details?data=<data>`. Hesabe answers
   with the session's token, amount, currency and the payment types enabled for it.
5. The SDK writes the token down on the device, then opens the payment in a web view
   inside the sheet.
6. The customer pays on Hesabe's, KNET's or the bank's page.
7. Hesabe navigates to the session's `responseUrl` or `failureUrl`. The SDK ends the flow
   there and covers the page with "Confirming your payment…". The return page is never
   shown.
8. The SDK asks Hesabe how the payment ended, with
   `GET api/transaction/enquire/<token>`, and returns the result to the app.
9. The app shows the result. Your server confirms it with its own keys before it
   releases the order.

Steps 4 and 8 need no key. The session's `data` and token are enough for them and for
nothing else.

## What the checkout sheet shows

| The method list | Opening the method | KNET's page | Hesabe's card form |
|---|---|---|---|
| <img src="images/method-list.png" width="180" alt="The method list"> | <img src="images/sheet-connecting.png" width="180" alt="Connecting to KNET"> | <img src="images/knet-page.png" width="180" alt="KNET's page in the sheet"> | <img src="images/card-form.png" width="180" alt="Hesabe's card form in the sheet"> |

- The sheet is presented the moment it has a session, or `present` is called. The request
  for the session's details runs while the sheet rises, so the loader costs the customer
  no time.
- A lost connection while the session is read is reported in the sheet with a "Try
  again" button. Reading a session changes nothing at Hesabe, so it is safe to repeat.
- The method list is drawn in React Native. It shows the methods you asked for that the
  account has, each with Hesabe's logo and the amount above them.
- The payment page is Hesabe's, in a web view under your app's title bar. A loader with
  a line of text ("Connecting to KNET…", "Opening secure card form…") covers it until
  the first page has finished loading.
- When the flow ends the page is covered again while Hesabe is asked, and the settled
  outcome stays on screen for a moment before the sheet closes: "Payment complete",
  "Card saved" or "Payment not completed".
- The customer cannot swipe the sheet away. Cancel is the way out, and Android's Back
  button acts as Cancel, so the end of every payment is seen and looked up.
- The sheet is a React Native `Modal`: a form sheet on iOS, the full screen on Android.
  With Arabic strings it is laid out right to left.

## How each method opens

`methods` decides what the SDK opens. One session, created with `paymentType` `0`, serves
all of them.

| The app passes | The SDK opens | What Hesabe serves |
|---|---|---|
| `[PaymentMethod.knet]` | `GET payment?data=<data>&paymentType=1` | A redirect straight to KNET's page. |
| `[PaymentMethod.card]` | `GET pay/webview?data=<data>&locale=en` | The embedded card form: the card fields and a pay button, with 3-D Secure in the same page. |
| Several methods | The list, then the chosen method as above. | |
| No methods | `GET payment?data=<data>` | Hesabe's Indirect Method page, with every method enabled on the account. |
| The Apple Pay button, on iOS | Your hosted button page, with the payment's settings in the URL fragment. | Hesabe's Apple Pay script validates the merchant and takes the payment. |

On Android the Apple Pay types, 9 to 14, are taken out of `methods` before the list is
built: Apple Pay is WebKit's. Google Pay, type 16, is never offered on either platform.

### Cards and card gateways

Hesabe has one payment type per card gateway: 2 is Visa and Mastercard through MPGS, 5
is the same cards through CyberSource, and 7 and 8 are American Express. Which gateway
an account has is Hesabe's setting, and it can change: the sandbox account listed MPGS on
17 November 2026, CyberSource from 26 November 2026 and MPGS again on 3 December 2026.

The SDK reads the gateway from the session and does not ask the app to know it:

- `PaymentMethod.card` is offered as whichever of 2 and 5 the account has.
  `PaymentMethod.amex` stands for 7 and 8 the same way.
- A card opens in the embedded card form when the account has the Direct Method. The
  form uses the account's gateway whichever card type was asked for.
- A card on an account without the Direct Method, and American Express until the form
  lists it for the account, opens Hesabe's payment page for that card type instead.

Hesabe serves the card form to in-app web views only. A browser, and an iPad web view
that asks for desktop pages, get HTTP 403 (sandbox, November 2026, with the iOS SDK),
and so did a command-line client on 4 December 2026. On iOS the SDK asks for the mobile
page on every device. Android's web view is served the form as it is: a card was paid in
it on an Android 16 emulator on 4 December 2026.

## How the result is decided

The flow in the web view ends in one of three ways: Hesabe navigates to a return URL, the
customer taps Cancel, or a page fails to load. None of them says how the payment ended.
Reaching `responseUrl` proves nothing, and the Apple Pay sheet says "Done" before Hesabe
answers. So in every case the SDK asks Hesabe, with
`GET api/transaction/enquire/<token>`:

| What Hesabe has for the token | Result |
|---|---|
| An attempt with status `SUCCESSFUL` | `paid` |
| An attempt with status `AUTHORIZED` and amount `0.000` | `cardSaved` |
| An attempt with status `FAILED`, `CANCELLED` or `DECLINED` | `failed` |
| An attempt with any other status | `pending` |
| No answer from Hesabe | `unconfirmed`, with the error |
| No transaction: HTTP 404 "Transaction not found" | By how the page ended, below. |

How the page ended decides how often Hesabe is asked, and what no transaction means:

| How the page ended | Lookups | No transaction at Hesabe is |
|---|---|---|
| Hesabe navigated to a return URL | Five, over about ten seconds | `unconfirmed`, with a `noTransaction` error |
| A page failed after the first page was shown | Five, over about ten seconds | `unconfirmed`, with a `noTransaction` error |
| The customer tapped Cancel | One | `canceled` |
| The first page failed before it was shown | One | `notStarted`, with the page's error |

- After a return a transaction is expected, so the lookup is repeated while Hesabe
  records it: five lookups at most, because Hesabe limits lookups.
- A page that fails once the customer has had one in front of them is treated the same
  way. The customer may have submitted it before the connection dropped. `unconfirmed`
  keeps the payment's token, so `recoverPayments()` asks again at the next launch.
- After Cancel there is one lookup. A customer who paid and then tapped Cancel still gets
  `paid`. Android's Back button is Cancel.
- `notStarted` is only for a first page that never showed: there was nothing to pay on.
  Its token is dropped.
- A session Hesabe has recorded several attempts for is paid if any of them is.

The statuses were read on the sandbox with the iOS SDK in November 2026: `SUCCESSFUL` for
a paid KNET and card payment, `FAILED` for a declined card and for an abandoned 3-D
Secure, and `AUTHORIZED` with amount `0.000` for a card saved without a charge.

### Why your server confirms it

The result the SDK returns is Hesabe's answer, read on the customer's device. A device
can be tampered with, so that answer is for the screen. Your server stored the session's
token when it created the session. It asks Hesabe's Transaction Enquiry API by that
token, with its keys, and releases the order when the record is paid and its amount and
order reference are the order's. A webhook from Hesabe is a prompt for the same lookup.

The demo shows both answers on its result screen, "What the SDK reported" beside "What
the server confirmed with Hesabe".

## Payments the app never saw finish

A customer can pay in a banking app and never come back, and Android or iOS can close the
app during 3-D Secure. Hesabe has no idempotency keys, so a payment must never be sent
twice to find out.

The SDK writes the session's token to AsyncStorage, under the key
`com.hesabe.sdk.pendingPayments`, before the payment page opens. It removes the token
when Hesabe reports the payment paid, failed or never attempted. A token that is still
there at the next launch is a payment whose end the app did not see:
`HesabeClient.recoverPayments()` asks Hesabe about each and returns those that have since
been paid, saved or failed. Tokens older than a week are dropped.

AsyncStorage answers later than a function call does, so the SDK makes its changes to the
list one after another. A payment that starts while the launch-time recovery is still
writing is not lost. A store that cannot be written does not stop a payment.

The token is the only thing the SDK itself writes to the device. What the web views keep
differs by platform, as [What the web view keeps](#what-the-web-view-keeps) says. The
logos are public images, fetched with React Native's image loader and kept in its cache.

## Saved cards

A saved card belongs to a Hesabe customer, and every call that creates the customer,
lists the cards, charges one or removes one needs the merchant keys. So those calls are
your server's, and the SDK has none of them.

| What happens | Who does it | Hesabe call |
|---|---|---|
| Create the customer, once per user | Your server | `POST api/direct-payment/customer` |
| Offer to save the card during a payment | Your server, in the session | `POST checkout` with `saveCard` and `customer_id` |
| Save a card without a charge | Your server, in the session | `POST checkout` with amount `0.000`, `saveCard` and `customer_id` |
| Enter the card | The SDK | Hesabe's card form |
| List the customer's cards | Your server | `GET api/direct-payment/cards` |
| Pay with a saved card | Your server | `POST api/direct-payment/charge-card` |
| Remove a card | Your server | `DELETE api/direct-payment/cards/{cardId}` |

The SDK's part is the card form. The session tells it what to show:

- A session with `saveCard` and a customer makes the form show "I agree that my card
  details will be securely saved".
- A session with amount `0.000` and a customer makes the form's button read "Save Card".
  Hesabe authenticates the card, stores it and charges nothing. It records that as
  `AUTHORIZED` with amount `0.000`, which the SDK returns as `cardSaved`.

A charge on a saved card is one request from your server with no page and no 3-D Secure:
Hesabe authenticated the card when it was saved. The answer is the result, `CAPTURED`
when paid. Your server sends it once and never retries it, because a retry is a second
charge.

## Apple Pay

Apple Pay is for iOS. On Android `HesabeApplePayButton` draws nothing.

Apple Pay through Hesabe starts from a web page on a domain that Hesabe has registered
with Apple for the merchant. WebKit starts Apple Pay only on a page fetched over HTTPS
from that domain, so the page cannot ship inside the app.

So `HesabeApplePayButton` is a web view the size of a button. It loads
[`hosting/apple-pay.html`](../hosting/apple-pay.html) from your domain, and that page
draws WebKit's own Apple Pay button on a clear background. Around it the SDK draws the
rest in React Native: a stand-in tile while the page loads, a dimmed press, "Processing"
while Hesabe charges, and "Try again" with the reason when the page cannot start.

1. The SDK reads the session, as the checkout sheet does, and checks that the Apple Pay
   payment type is enabled for it.
2. It loads the hosted page with the payment's settings in the URL fragment: the
   session's `data`, the environment, the payment type and the button's wording, colours
   and language. Browsers never send the fragment to a server, so the page is the same
   static file for every payment and holds no keys.
3. The page loads Hesabe's Apple Pay script, pinned to a version and checked with an
   integrity hash, and shows the button.
4. The customer taps the button. Hesabe's script opens the Apple Pay sheet and validates
   the merchant with Apple through Hesabe.
5. The customer authorises. The script sends the page to Hesabe with the payment, and
   Hesabe navigates to the session's `responseUrl`.
6. The SDK ends that navigation and asks Hesabe how the payment ended, exactly as the
   checkout sheet does.

- Closing the Apple Pay sheet sends the page to a cancel address that the SDK also
  stops. The button stays ready for another tap.
- If Hesabe has not come back 45 seconds after the customer authorised, the SDK asks
  Hesabe anyway and reports what it finds.
- A button that leaves the screen while Hesabe is charging stops nothing. The wait, the
  lookups and the call to `onResult` go on without it, because the customer may have
  paid and the pending token is removed with the result.
- A button page that has not drawn within 20 seconds is reported as "Try again".
- The SDK reads everything off navigations and injects no script into the page. WebKit
  turns Apple Pay off in a web view the app has injected script into.

This SDK's button has not been run on a device. It is type-checked with the rest of the
SDK, and the address it loads and the way it reports a payment are tested under Jest
with a stand-in for the web view. The hosted page is the iOS SDK's page, unchanged. The
iOS SDK's button took a production payment through an earlier version of that page on
1 December 2026, from before the three lines that take the button's wording, colours and
language from the app.

## What the web view has to do

`src/ui/PaymentWebView.tsx` is the web view behind the sheet, built on
`react-native-webview`. An app that draws its own screen with the core entry point has to
do the same things:

- **End the flow at the return address.** `react-native-webview` has no event for a
  server redirect, and Hesabe returns to `responseUrl` with one. So the SDK looks for
  the return address in every navigation event it is given: the question whether a
  navigation may start, the start of a load, the progress of a load, an HTTP error and
  the end of a load. The first one that carries it ends the flow. The page is covered at
  once and Hesabe is asked, so a slow or missing page on the merchant's site cannot
  strand a customer who has paid. When the address arrives in the question, the SDK
  refuses the navigation. When it arrives in a later event, the SDK stops the load.
- **Hand off to banking apps.** KNET and several issuers send the customer to a banking
  app over a custom URL scheme, and on Android over an `intent://` address. A web view
  drops those. The SDK opens them with `Linking.openURL`. From an `intent://` address it
  tries the app's own scheme first. When no app takes it and the address names an
  https page to fall back to, that page is loaded in the payment web view itself, as a
  browser does: in another browser the bank would not know the customer, and the return
  would happen there. With no such page, the app's page in the store is tried. The SDK
  does not ask `Linking.canOpenURL` first, which answers `false` for every scheme the
  app has not declared.
- **Open popups in place.** Some 3-D Secure pages open with `target="_blank"`. On iOS
  the library loads such a page in the same view when no handler for new windows is set,
  and the SDK sets none. On Android the SDK turns off support for several windows, which
  makes the page open in place.
- **Ask for the mobile page.** An iPad web view asks for desktop pages by default, and
  Hesabe's card form answers those with HTTP 403. The SDK sets the content mode to
  mobile.
- **Start each payment without the last one's cookies.** The web view is created with
  `incognito`. What that clears, and what it leaves, differs by platform:
  [What the web view keeps](#what-the-web-view-keeps).
- **Inject no script.** No `onMessage`, no `injectedJavaScript` and no
  `injectJavaScript()`. On iOS `react-native-webview` adds a script of its own to every
  page unless `enableApplePay` is set, so the SDK sets it on the payment web view and on
  the Apple Pay button. Apple Pay then keeps working in the same process.
- **Treat an early HTTP error as a refusal.** An error status on the first page is
  Hesabe refusing the session, and the result is `notStarted`.
- **Show no error page.** A load that fails ends the flow, the status view covers the
  page, and Hesabe is asked. The library's own error screen is turned off.

### Where it differs from the iOS SDK

The iOS SDK drives `WKWebView` directly. This SDK drives it, and Android's web view,
through `react-native-webview` 14. These are the places where that changes what happens:

- **The return is seen in an event, not in a redirect callback.** The iOS SDK cancels
  the redirect itself. Here the navigation can have begun before the event that carries
  the return address arrives, and the load is then stopped. The page is covered in
  either case.
- **Android gives the app 250 ms to answer.** The library asks the app about each
  navigation on Android and waits 250 ms for the answer, then lets the load go ahead.
  When the answer for a banking app's address comes later than that, the web view tries
  the address itself, the load fails, and Android's own error page takes the place of
  the bank's page. The SDK goes back on that failure, which puts the bank's page on
  screen again. The app is still opened, a moment late. A return address with the
  app's own scheme that meets the same delay ends the flow from the failure it raises.
- **Android does not ask about the first page.** The question is put for every
  navigation after the first load. The first page is the SDK's own address.
- **Android does not say which frame navigates.** Every navigation is treated as the
  page's own. A frame that goes to a banking app's address is handed to the system, and
  a frame that goes to the return address ends the flow.
- **Android has no separate store for one web view.** The payment shares the app's web
  view profile, as [What the web view keeps](#what-the-web-view-keeps) sets out.
- **Android reports a failed load as finished, then as failed.** The SDK lifts the
  loader one frame after "finished", so the failure is seen first.
- **A lost connection is worded by React Native.** The sheet shows "Could not reach
  Hesabe:" and the message of the failed `fetch`. On Android that message is the
  system's own English text for the failure, where the iOS SDK shows iOS's sentence in
  the device's language.
- **iOS times the first page.** On iOS the library reports a load that fails before
  the page is committed, and has no event for one that fails after. A first page that
  has not finished loading after 60 seconds therefore ends as a page that never showed.
  The loader is lifted only by a page that finished loading, never by the timer. On
  Android the web view reports every failed load, and no timer runs.
- **The Apple Pay button refuses new windows with a handler.** The library does not say
  whether a navigation has a target frame under the New Architecture, which is how the
  iOS SDK tells a new window apart.
- **The Apple Pay button page is timed by the SDK.** The library has no setting for a
  request timeout, so a timer of 20 seconds stands in for it.
- **HTTP statuses below 400 are not reported.** The library reports a status of 400 or
  more. The iOS SDK treats any status but 200 on the button page as a failure. Here a
  status from 201 to 299 is not seen.
- **The stand-in for the Apple Pay button is a plain tile**, black or white. Drawing
  Apple's own button needs native code, and the SDK has none.
- **The device language on Android is the locale of the app's resources.** On iOS it is
  the first language in the customer's list, as in the iOS SDK.
- **Logos are components.** `HesabeMethodLogo` is the badge, and `HesabeLogos.fetch`
  says whether Hesabe has a logo. There is no image object to hand to another view.

### What the web view keeps

The payment web view and the Apple Pay button are created with the library's
`incognito` setting. It does not mean the same thing on the two platforms:

| | iOS | Android |
|---|---|---|
| Where a payment's cookies, cache and storage live | In a store of the web view's own, in memory. | In the app's one web view profile, on disk, shared by every web view in the app. |
| When a payment opens | Nothing is cleared: the store is new. | Every cookie in the profile is removed and the cache is cleared, those of your own web views included. Saving of passwords and form data is turned off. |
| During a payment | Nothing reaches the disk. | The cache is not used. The gateway's cookies are written to disk as each page finishes loading. |
| When a payment ends | The store goes with the web view. | Nothing is cleared. The gateway's cookies stay on disk until the next payment opens, also when the app is closed during a payment. |
| `localStorage` and other DOM storage | Gone with the store. | Never cleared. |

The iOS column is read from the library's source. The Android column is read from the
source and was run on an emulator on 4 December 2026, with WebView 133: a cookie and a
`localStorage` value were written on KNET's test page in one payment. In the next payment
the cookie was gone and the value was still there. After the first payment had ended, and
after the app was stopped during the second, the session cookies of KNET's test page and
of `sandbox.hesabe.com` were in the web view's cookie file.

## The Hesabe calls

These are the calls the iOS SDK makes, and this SDK makes the same ones:

| Call | Who makes it | Answer |
|---|---|---|
| `POST checkout` | Your server | The session's `token` and `response.data`. |
| `GET api/checkout-details?data=<data>` | The SDK | The session's token, amount, currency and enabled payment types. |
| `GET payment?data=<data>` | The SDK | Hesabe's page with every method. |
| `GET payment?data=<data>&paymentType=1` | The SDK | A redirect straight to KNET. |
| `GET pay/webview?data=<data>&locale=en` | The SDK | The embedded card form. |
| `GET api/transaction/enquire/<token>` | The SDK | The transaction once one exists; 404 "Transaction not found" before. |
| `GET api/transaction/<token>` | Your server | Hesabe's record of the payment, for the confirmation. |
| `POST api/direct-payment/customer` | Your server | The `customer_id` saved cards belong to. |
| `GET api/direct-payment/cards` | Your server | The customer's saved cards. |
| `POST api/direct-payment/charge-card` | Your server | The charge, `CAPTURED` when paid. |
| `DELETE api/direct-payment/cards/{cardId}` | Your server | The card is removed. |

This SDK and the example's stand-in server made the calls in this table from an Android
emulator against the sandbox on 4 December 2026, on commit `0dbd58c`, and got these
answers. The one exception is `POST api/direct-payment/customer`: the example creates
its customer once and keeps it, and that call was made on 3 December 2026.

Hesabe's refusals, as seen on the sandbox on 4 December 2026:

| Asked | Hesabe answered |
|---|---|
| `api/checkout-details` with a well-formed string that is not a session | HTTP 400, "Failed to decrypt data parameter" |
| `api/checkout-details` with the session of a payment that was paid a minute before | HTTP 404, "Checkout session not found or already processed" |
| `pay/webview` from a command-line client instead of a web view | HTTP 403 |
| `api/transaction/enquire` for a session nobody paid | HTTP 404, "Transaction not found" |

The SDK takes every answer to `api/checkout-details` other than HTTP 200 with a session
in it as a refusal, and reports `notStarted` with Hesabe's message. Not seen with this
SDK: a session made on the other environment, and a session that expired.

The SDK's own calls are plain `fetch` requests with a timeout of 20 seconds. They ask for
a fresh answer with a `Cache-Control: no-cache` header, so a lookup is never answered
from a cache.

The hosts an app using the SDK reaches:

| Host | For |
|---|---|
| `sandbox.hesabe.com` or `api.hesabe.com` | The session, the payment pages, the card form and the outcome. |
| KNET's, the bank's and the card gateway's own hosts | The pages the customer pays and authenticates on, inside the web view. |
| `hesabe-assets-ir.s3.eu-west-1.amazonaws.com` | The method logos. |
| Your Apple Pay page's host, and `unpkg.com` for Hesabe's Apple Pay script | The Apple Pay button only. |

## The files

| File | What it does |
|---|---|
| `src/core/HesabeSession.ts` | Holds the session's `data`. Unwraps an embedded session. |
| `src/core/HesabeClient.ts` | The keyless calls: session details, payment page and card form addresses, outcome. |
| `src/core/CheckoutDetails.ts` | What Hesabe says about a session: amount, enabled methods, the card gateway. |
| `src/core/HesabeTransaction.ts` | A payment as Hesabe recorded it, and the seven results. |
| `src/core/HesabePendingPayments.ts` | The tokens of payments in flight, kept across launches. |
| `src/core/HesabeSavedCard.ts` | One saved card as Hesabe lists it, for your server to pass through. |
| `src/core/PaymentMethod.ts` | Hesabe's payment type ids, their names and their logo addresses. |
| `src/core/ReturnURLs.ts` | The two return addresses, and the test for a navigation that reached one. |
| `src/core/HesabeError.ts` | The four kinds of error the SDK reports. |
| `src/ui/HesabeCheckoutSheet.tsx` | Reads the session, shows the method list, the card form or the page, settles the result. |
| `src/ui/MethodPicker.tsx` | The method list: the amount, then a row for each method with its logo. |
| `src/ui/PaymentWebView.tsx` | Hesabe's page or card form in a web view: bank app hand-off, 3-D Secure popups, return detection. |
| `src/ui/navigation.ts` | The rule for each navigation: load it, hand it to the system, or end the flow. |
| `src/ui/StatusView.tsx` | What the sheet shows between pages: a loader with a line of text, the settled result, a failure with "Try again". |
| `src/ui/HesabeLogos.tsx` | Hesabe's logo for each method, fetched once and drawn on a badge. |
| `src/ui/HesabeApplePayButton.tsx` | The Apple Pay button and its loading, processing and retry states. iOS only. |
| `src/ui/ApplePayWebButton.tsx` | The web view behind the Apple Pay button, and what its navigations mean. |
| `src/ui/applePayPage.ts` | The hosted page's address, with the payment's settings in the fragment. |
| `src/ui/HesabeStrings.ts` | The SDK's own texts, in English and Arabic. |
| `hosting/apple-pay.html` | The page behind the Apple Pay button, the one file that is hosted. |

`src/index.ts` is the entry point with the sheet and the button. `src/core/index.ts` is
the core alone. Nothing in `src/core` imports React, React Native's components or the
web view.

### How the package is shipped

The package holds its TypeScript source and nothing built from it. `main`, `types` and
`exports` in `package.json` point at `src/index.ts`, and Metro compiles it with the app.
That is what makes the install from Git work today: npm copies the repository as it is,
with no build to run on the merchant's machine and no built files kept in the
repository.

It has two costs. A Jest test needs the lines in
[If your app has Jest tests](INTEGRATION.md#if-your-app-has-jest-tests). A tool that
reads `main` without Metro or TypeScript finds TypeScript there.

A compiled build, JavaScript with declaration files, removes both costs and adds a
build before every publish. It is a choice for the day the package goes to npm, where
the published files are built once. It changes nothing in the SDK's API, and it has not
been set up.

## Things that matter

- The result comes from `api/transaction/enquire`, never from the redirect.
- The result is for the screen. Release the order from your server.
- A session is single use. After any result except `notStarted`, the next attempt needs
  a new session.
- Send `response.data` to the app, not `token`. The payment page does not open with the
  token.
- A saved-card charge is one request with no page. Your server sends it once and never
  retries it.
- Amounts are shown as Hesabe reports them, never computed on the device.
- `HesabeTransaction.rawJSON` holds the customer's name, email and mobile number. Keep it
  out of logs.
- On Android, opening a payment removes the cookies and clears the cache of every web
  view in the app, and the gateway's cookies stay until the next payment opens:
  [What the web view keeps](#what-the-web-view-keeps).

## What has been run

Each run names the commit it was made on. Nothing that `src`, `hosting` or `example` does
has changed since `0dbd58c`: the commits after it hold tests, CI, these guides and one
comment in `src`.

- **On every push**, GitHub Actions type-checks, lints and tests the package, and
  bundles the example for Android and iOS. It builds the example for Android and for the
  iOS simulator. It installs the package from Git into a new React Native Community CLI
  app, on React Native 0.88.1 and on 0.81.6, with the README's two commands. It
  type-checks that app, runs its Jest test, bundles it for iOS and builds it for Android.
- **The tests** are the iOS SDK's tests, written again for Jest against the same recorded
  answers from Hesabe. Beside them stand tests for amounts, return URLs, the navigation
  rules, ids too large for a JavaScript number, the pending-payments store, the Apple Pay
  page address and the texts. The sheet and the Apple Pay button are also rendered under
  Jest with a stand-in for the web view: the `session` prop, a page that fails before
  and after it was shown, the limit on the first page on iOS, the hand-off to a banking
  app, an Apple Pay result reported after the button has left the screen, and the
  settings each web view is given.
- **Android, commit `0dbd58c`, 4 December 2026.** The example was driven on an Android 16
  emulator (API 36, WebView 133, React Native 0.88.1 with the New Architecture, Expo
  SDK 58, `react-native-webview` 14.0.1) against the sandbox. Each payment ended on the
  example's result screen, which shows the SDK's result beside what the example's
  stand-in server read from Hesabe:

| Flow | The SDK reported | The server confirmed |
|---|---|---|
| KNET, paid | `paid`, SUCCESSFUL | SUCCESSFUL |
| KNET, closed with Cancel | `canceled` | NOT_FOUND |
| KNET, closed with Android's Back button | `canceled` | NOT_FOUND |
| A card in the card form, through 3-D Secure | `paid`, SUCCESSFUL | SUCCESSFUL |
| A card saved with amount 0.000 | `cardSaved`, AUTHORIZED | AUTHORIZED |
| A charge on that saved card | Not involved: the server charges | CAPTURED |
| That card removed | Not involved | The list of cards was empty afterwards. |
| A payment that saves the card | `paid`, SUCCESSFUL | SUCCESSFUL, and the card was listed afterwards. |
| The Indirect Method page, opened, then closed with Cancel | `canceled` | NOT_FOUND |
| The method list | KNET, Visa / Mastercard and American Express under the amount. | |
| Dark mode and Arabic: the method list, the loaders, KNET paid | `paid`, SUCCESSFUL | SUCCESSFUL |
| The connection cut while the sheet read the session | "Could not reach Hesabe" with "Try again". With the connection back, "Try again" opened KNET's page. Closed with Cancel: `canceled` | NOT_FOUND |

- **Android, American Express, the code of tag `1.2.0`, 14 December 2026.** Hesabe
  turned American Express on for the sandbox account on 13 December. The card form lists
  it as `AMEX`, so the sheet opens the form for it, and the form asked no 3-D Secure
  question for either test card. On the same emulator, from the method list:

| Flow | The SDK reported | The server confirmed |
|---|---|---|
| American Express, test card `340000000002708` | `paid`, SUCCESSFUL | SUCCESSFUL |
| American Express, test card `370000000000002`, which the test gateway declines | `failed`, FAILED | FAILED |

- **Android, the hand-off to a banking app, 4 December 2026.** The code of `060cc4d` in
  a probe build, never committed, that opened a stand-in bank page in the sheet on the
  same emulator. An `intent:` link whose app was missing loaded its `https` fallback
  page inside the sheet. A link the web view tried to load itself, because the answer
  took longer than 250 ms, gave `net::ERR_UNKNOWN_URL_SCHEME`, and the bank's page was on
  screen again after the SDK went back, with no second request to the bank. No real
  banking app was installed.
- **Android, what the web view keeps, commit `060cc4d`, 4 December 2026.** The run under
  [What the web view keeps](#what-the-web-view-keeps).
- **Android, a payment settled at the next launch, 3 December 2026.** A card payment was
  left at 3-D Secure and the app was closed. At its next launch `recoverPayments()`
  returned the payment as failed, and the example opened it as a result. That was the
  code committed as `f1bce7b` and has not been repeated since. The screenshots in these
  guides are from the same day.
- **iOS simulator, commit `3226451`, 3 December 2026.** The example was driven on an
  iPhone 17 simulator in GitHub Actions (iOS 26.2, a release build made with Xcode 26.6)
  against the sandbox: the method list, KNET's page opened and cancelled, and a card
  payment in the card form through 3-D Secure, which ended with the server's
  confirmation beside the SDK's.
- **A KNET payment has not been completed on iOS.** On 3 December the test driver did
  not get the three fields of KNET's page filled in one attempt. Two more rounds on
  4 December 2026, on `0dbd58c` with an XCUITest driver, ended without a result: in the
  first the simulator had not finished starting, and in the second GitHub's runner lost
  its connection while the test was running and returned no log. It is left for a real
  iPhone.
- Not run: an iPhone or an iPad. On iOS, saved cards, the Indirect Method page, the
  payment settled at the next launch, dark mode and Arabic have not been run either.
  What these guides say about them on iOS comes from the code and from the iOS SDK.
- Not run: the Apple Pay button on a device, as [Apple Pay](#apple-pay) says.
- Not run: American Express on iOS, and a Visa or Mastercard that is declined.
- Not run: a real banking app, a page that opens a new window, an HTTP error on the
  first page, and the limit on the first page on iOS. The rules for all four are tested
  under Jest.
- Not run: Expo Go, any React Native version other than 0.88.1, and any version of the
  three packages other than those in the [integration guide](INTEGRATION.md#requirements).
