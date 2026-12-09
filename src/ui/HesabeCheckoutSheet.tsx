import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import {
  HesabeClient,
  HesabeError,
  HesabePendingPayments,
  PaymentMethod,
  PaymentResult,
  PendingPayment,
  type CheckoutDetails,
  type HesabeConfiguration,
  type HesabeSession,
} from '../core';
import { trackPendingPayment } from '../core/HesabePendingPayments';
import { deferred, pause, type Deferred } from './async';
import { HesabeLogos } from './HesabeLogos';
import { HesabeStrings, isRightToLeft, opening, summary } from './HesabeStrings';
import { MethodPicker } from './MethodPicker';
import { usePalette } from './palette';
import { PaymentWebView, type PageOutcome } from './PaymentWebView';
import { SessionGate } from './sessionGate';
import { SheetBar } from './SheetBar';
import { StatusView, type Status } from './StatusView';

export interface HesabeCheckoutSheetProps {
  readonly configuration: HesabeConfiguration;

  /**
   * A session your server created. The sheet presents when this becomes a session, and
   * `onResult` is the place to set it back to `null`. It is single use: after any result
   * except `notStarted`, pay again with a new one.
   *
   * Sessions are told apart by their `data`, so a new object for the same session
   * presents nothing new. A session set while another is being presented is ignored.
   */
  readonly session?: HesabeSession | null | undefined;

  /**
   * The payment methods to offer. One opens that method directly. Several show a
   * native list of those enabled for the session, each with Hesabe's logo. None opens
   * Hesabe's own page with every enabled method. Ignored by a session that only saves a
   * card.
   */
  readonly methods?: readonly PaymentMethod[] | undefined;

  /** The words the sheet shows. English or Arabic by the device language when left out. */
  readonly strings?: HesabeStrings | undefined;

  /** Called once for each session, after Hesabe has been asked how the payment ended. */
  readonly onResult?: ((result: PaymentResult) => void) | undefined;

  /** For `present()`, in place of the `session` prop. */
  readonly ref?: Ref<HesabeCheckoutSheetHandle> | undefined;
}

/** What a `ref` to the sheet can do. */
export interface HesabeCheckoutSheetHandle {
  /**
   * Presents the payment and returns once Hesabe has been asked how it ended.
   *
   *     const result = await sheet.current.present(session, [PaymentMethod.knet]);
   *
   * @param methods as the `methods` prop.
   */
  present(session: HesabeSession, methods?: readonly PaymentMethod[]): Promise<PaymentResult>;
}

/** What the sheet is showing. */
type Screen =
  /** The first screen: a loader while the session is read, or the offer to try again. */
  | { readonly kind: 'loading'; readonly status: Status }
  | {
      readonly kind: 'picker';
      readonly methods: readonly PaymentMethod[];
      readonly amount: string;
      readonly onChoice: (method: PaymentMethod) => void;
    }
  | {
      readonly kind: 'page';
      readonly url: string;
      readonly title: string | undefined;
      readonly loadingMessage: string;
      readonly ended: Status | undefined;
      readonly onOutcome: (outcome: PageOutcome) => void;
    };

/**
 * The ready-made checkout: a sheet that takes one session, lets the customer pay, asks
 * Hesabe how it ended, and reports that.
 *
 *     <HesabeCheckoutSheet
 *       session={session}
 *       configuration={configuration}
 *       methods={[PaymentMethod.knet, PaymentMethod.card]}
 *       onResult={(result) => {
 *         setSession(null);
 *       }}
 *     />
 *
 * Cards are entered in Hesabe's embedded card form inside the sheet. A session with
 * amount `0.000` and a customer shows the same form to save a card without a charge.
 *
 * The sheet is on screen as soon as it has a session, with a loader for every step
 * that waits on Hesabe: reading the session, opening the payment page, and confirming
 * the payment.
 */
export function HesabeCheckoutSheet(props: HesabeCheckoutSheetProps): ReactElement {
  const { configuration, session } = props;
  const palette = usePalette();

  const [screen, setScreen] = useState<Screen | undefined>(undefined);
  const [isVisible, setIsVisible] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  // What Cancel does at this step. `undefined` while Hesabe is asked how the payment
  // ended: the customer waits for that answer.
  const [cancel, setCancel] = useState<(() => void) | undefined>(undefined);
  const [strings, setStrings] = useState<HesabeStrings>(HesabeStrings.english);

  const isPresenting = useRef(false);
  const dismissal = useRef<Deferred<void> | undefined>(undefined);

  // The newest props, for a payment that outlives the render that started it.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  const run = useCallback(
    async (
      current: HesabeSession,
      methods: readonly PaymentMethod[],
      words: HesabeStrings,
    ): Promise<PaymentResult> => {
      const client = new HesabeClient(configuration.environment);
      const loading: Status = { kind: 'loading', message: words.preparing };
      setIsBusy(false);
      setScreen({ kind: 'loading', status: loading });
      setIsVisible(true);

      // Fetched while the session is read, so the method list opens with its logos.
      if (methods.length > 1) HesabeLogos.prefetch(methods);

      // The request runs while the sheet rises, so the loader costs the customer no time.
      let details: CheckoutDetails;
      for (;;) {
        const canceled = deferred<'canceled'>();
        setCancel(() => () => canceled.resolve('canceled'));
        const attempt = client.details(current).then(
          (read) => ({ details: read }),
          (error: unknown) => ({ error: hesabeError(error) }),
        );
        const outcome = await Promise.race([attempt, canceled.promise]);
        if (outcome === 'canceled') return PaymentResult.canceled;
        if ('details' in outcome) {
          details = outcome.details;
          break;
        }

        // Reading a session changes nothing at Hesabe, so a lost connection is
        // tried again in place. A session Hesabe refused stays refused.
        const error = outcome.error;
        if (error.kind !== 'connection') return PaymentResult.notStarted(error);
        const again = deferred<boolean>();
        setCancel(() => () => again.resolve(false));
        setScreen({
          kind: 'loading',
          status: {
            kind: 'failure',
            message: error.message,
            retryTitle: words.tryAgain,
            onRetry: () => again.resolve(true),
          },
        });
        if (!(await again.promise)) return PaymentResult.notStarted(error);
        setScreen({ kind: 'loading', status: loading });
      }

      // Apple Pay is WebKit's, so its payment types are never in the list on Android.
      const requested =
        Platform.OS === 'ios'
          ? methods
          : methods.filter((method) => !PaymentMethod.isApplePay(method));
      // A session that only saves a card has one way through: the card form.
      const offered = details.isCardVerification ? [] : details.offered(requested);
      if (!details.isCardVerification && methods.length > 0 && offered.length === 0) {
        return PaymentResult.notStarted(
          HesabeError.configuration(
            'none of the requested payment methods is enabled for this session',
          ),
        );
      }

      let method = offered.length === 1 ? offered[0] : undefined;
      if (offered.length > 1) {
        const choice = deferred<PaymentMethod | undefined>();
        setCancel(() => () => choice.resolve(undefined));
        setScreen({
          kind: 'picker',
          methods: offered,
          amount: details.formattedAmount,
          onChoice: choice.resolve,
        });
        method = await choice.promise;
        if (method === undefined) return PaymentResult.canceled;
      }

      // Written down before the page opens: from here on money can move without
      // the app seeing the end of it.
      await trackPendingPayment(new PendingPayment(details.token, configuration.environment));

      // Cards go to Hesabe's embedded form. Every other method, and a card the form
      // does not take on this account, goes to Hesabe's payment page.
      const usesCardForm =
        details.isCardVerification || (method !== undefined && details.usesCardForm(method));
      const ending = deferred<PageOutcome>();
      const page: Screen = {
        kind: 'page',
        url: usesCardForm
          ? client.cardFormURL(current, words.languageCode)
          : client.paymentURL(current, method),
        title: details.isCardVerification
          ? words.addCard
          : (configuration.merchantDisplayName ??
            (method === undefined ? undefined : PaymentMethod.displayName(method))),
        loadingMessage: opening(words, method, usesCardForm),
        ended: undefined,
        onOutcome: ending.resolve,
      };
      // Not "payment failed": a charge may be in flight, or already taken in a
      // banking app. The sheet asks Hesabe before it says anything.
      setCancel(() => () => ending.resolve({ kind: 'canceled' }));
      setScreen(page);
      const outcome = await ending.promise;

      // The page is hidden behind a loader while Hesabe is asked what happened.
      setCancel(undefined);
      setIsBusy(false);
      setScreen({ ...page, ended: { kind: 'loading', message: words.confirming } });
      const result = await resultOfPage(client, details.token, outcome);

      // A pending or unconfirmed payment is left for recoverPayments() at the next launch.
      if (result.kind !== 'pending' && result.kind !== 'unconfirmed') {
        await HesabePendingPayments.resolve(details.token);
      }

      // The settled outcome shows for a moment before the sheet closes.
      const settled = summary(words, result);
      if (settled) {
        setScreen({ ...page, ended: { kind: 'result', ...settled } });
        await pause(1200);
      }
      return result;
    },
    [configuration.environment, configuration.merchantDisplayName],
  );

  const present = useCallback(
    async (
      current: HesabeSession,
      methods: readonly PaymentMethod[] = [],
    ): Promise<PaymentResult> => {
      if (isPresenting.current) {
        return PaymentResult.notStarted(
          HesabeError.configuration('the checkout sheet is already presenting a payment'),
        );
      }
      isPresenting.current = true;
      const words = latest.current.strings ?? HesabeStrings.automatic;
      setStrings(words);
      try {
        return await run(current, methods, words);
      } finally {
        // The result is reported once the sheet is off the screen, so the app can
        // present a screen of its own straight away.
        const closed = deferred<void>();
        dismissal.current = closed;
        setCancel(undefined);
        setIsVisible(false);
        // Only iOS says when a modal has gone. The wait is bounded: a result is never
        // held back by an event that does not arrive.
        if (Platform.OS === 'ios') await Promise.race([closed.promise, pause(1000)]);
        dismissal.current = undefined;
        setScreen(undefined);
        isPresenting.current = false;
      }
    },
    [run],
  );

  useImperativeHandle(props.ref, () => ({ present }), [present]);

  // The `session` prop presents each session once, however often the app renders
  // and whatever object holds the session: the effect follows its `data`.
  const [gate] = useState(() => new SessionGate());
  const data = session?.data;
  useEffect(() => {
    const next = latest.current.session;
    if (!gate.admits(data, isPresenting.current) || !next) return;
    void present(next, latest.current.methods ?? []).then((result) => {
      latest.current.onResult?.(result);
    });
  }, [data, gate, present]);

  // A sheet that leaves the screen mid-payment acts as Cancel: Hesabe is asked once,
  // and the payment's token is kept or dropped by what it answers.
  const cancelNow = useRef(cancel);
  useEffect(() => {
    cancelNow.current = cancel;
  }, [cancel]);
  useEffect(() => () => cancelNow.current?.(), []);

  const title =
    screen?.kind === 'page'
      ? screen.title
      : screen?.kind === 'picker'
        ? (configuration.merchantDisplayName ?? strings.chooseMethod)
        : configuration.merchantDisplayName;

  return (
    <Modal
      visible={isVisible}
      animationType="slide"
      // A card sheet on iOS, as the iOS SDK presents it. Android shows the full screen.
      presentationStyle={Platform.OS === 'ios' ? 'formSheet' : 'fullScreen'}
      // The customer leaves through Cancel, so the end of the payment is always seen:
      // the sheet cannot be swiped away, and Android's Back button is Cancel.
      allowSwipeDismissal={false}
      onRequestClose={() => cancel?.()}
      onDismiss={() => dismissal.current?.resolve()}
      backdropColor={palette.background}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <SafeAreaProvider>
        <Sheet rightToLeft={isRightToLeft(strings)}>
          <SheetBar title={title} cancelTitle={strings.cancel} onCancel={cancel} busy={isBusy} />
          <View style={styles.body}>
            {screen?.kind === 'loading' ? <StatusView status={screen.status} /> : null}
            {screen?.kind === 'picker' ? (
              <MethodPicker
                methods={screen.methods}
                amount={screen.amount}
                rightToLeft={isRightToLeft(strings)}
                onChoice={screen.onChoice}
              />
            ) : null}
            {screen?.kind === 'page' ? (
              <PaymentWebView
                pageURL={screen.url}
                returnURLs={configuration.returnURLs}
                loadingMessage={screen.loadingMessage}
                ended={screen.ended}
                onOutcome={screen.onOutcome}
                onBusyChange={setIsBusy}
              />
            ) : null}
          </View>
        </Sheet>
      </SafeAreaProvider>
    </Modal>
  );
}

/** The sheet's frame: the app's background, clear of the status bar and the home bar. */
function Sheet(props: {
  readonly rightToLeft: boolean;
  readonly children: React.ReactNode;
}): ReactElement {
  const palette = usePalette();
  return (
    <SafeAreaView
      style={[
        styles.sheet,
        { backgroundColor: palette.background, direction: props.rightToLeft ? 'rtl' : 'ltr' },
      ]}
    >
      {props.children}
    </SafeAreaView>
  );
}

/**
 * Asks Hesabe how the payment ended, by how its page ended.
 *
 * A return, and a page that failed after the customer had one in front of them, may
 * both have sent a payment: Hesabe is asked five times over about ten seconds, and no
 * transaction is then `unconfirmed`, with the token kept for `recoverPayments()`.
 * Cancel, and a first page that never showed, are asked about once. No transaction is
 * then `canceled` for the one, and `notStarted` with the page's error for the other.
 */
async function resultOfPage(
  client: HesabeClient,
  token: string,
  outcome: PageOutcome,
): Promise<PaymentResult> {
  const mayHavePaid =
    outcome.kind === 'returned' || (outcome.kind === 'failed' && outcome.afterFirstPage);
  const result = await client.settle(token, { afterReturn: mayHavePaid });
  if (outcome.kind === 'failed' && result.kind === 'canceled') {
    return PaymentResult.notStarted(outcome.error);
  }
  return result;
}

function hesabeError(error: unknown): HesabeError {
  if (error instanceof HesabeError) return error;
  return HesabeError.connection(error instanceof Error ? error.message : String(error));
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
  },
  body: {
    flex: 1,
  },
});
