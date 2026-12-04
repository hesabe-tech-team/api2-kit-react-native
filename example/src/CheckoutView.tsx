import {
  HesabeApplePayButton,
  HesabeCheckoutSheet,
  HesabeClient,
  HesabePendingPayments,
  PaymentMethod,
  type HesabeSavedCard,
  type HesabeSession,
  type PaymentResult,
} from '@hesabe-pay/react-native';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  Alert,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import { Config, hesabeAmount } from './Config';
import { Form, formStyles, LabeledRow, Row, Section, Spinner } from './Form';
import { HistoryView } from './HistoryView';
import { PayButton } from './PayButton';
import {
  applied,
  Flow,
  recordOfCharge,
  recordOfResult,
  recordOfUnansweredCharge,
  type PaymentRecord,
} from './PaymentRecord';
import { ResultView } from './ResultView';
import { SandboxMerchantServer, type Order } from './SandboxMerchantServer';
import { SavedCardsSection } from './SavedCardsSection';
import { Screen } from './Screen';
import { useTheme } from './theme';
import { usePaymentHistory } from './usePaymentHistory';

/** Where the demo goes from the home screen. */
type Route = { readonly kind: 'result'; readonly id: string } | { readonly kind: 'history' };

/**
 * What the home screen is waiting for. It puts the spinner on the control that was
 * tapped and keeps every other control from starting a second payment.
 */
type Busy =
  /** From the tap on a pay button until that payment has a result. */
  | { readonly kind: 'paying'; readonly flow: Flow }
  | { readonly kind: 'charging'; readonly card: number }
  | { readonly kind: 'removing'; readonly card: number };

/** The payment in the checkout sheet: the order the server created, and how it was started. */
interface Attempt {
  readonly order: Order;
  readonly flow: Flow;
}

/**
 * Stands in for your server. In your app each of these calls goes to your own
 * server over HTTPS, and the keys stay there.
 */
const server = SandboxMerchantServer;

const showsApplePay = Config.applePayPage !== undefined && Platform.OS === 'ios';

/**
 * One product, a quantity, and every way of paying for it the SDK offers. Every
 * payment ends on `ResultView`, and every result stays in the payment history.
 */
export function CheckoutView(): ReactElement {
  const theme = useTheme();
  const [path, setPath] = useState<readonly Route[]>([]);
  const history = usePaymentHistory();
  // The payments Hesabe is being asked about right now.
  const [checking, setChecking] = useState<ReadonlySet<string>>(new Set());

  const [quantity, setQuantity] = useState(1);
  // Asks the server for a session whose card form offers to save the card.
  const [offersCardSaving, setOffersCardSaving] = useState(false);
  const [busy, setBusy] = useState<Busy | undefined>(undefined);

  const attempt = useRef<Attempt | undefined>(undefined);
  // The session the checkout sheet is paying. A session presents the sheet.
  const [sheetSession, setSheetSession] = useState<HesabeSession | null>(null);
  const [sheetMethods, setSheetMethods] = useState<readonly PaymentMethod[]>([]);

  // The order behind the Apple Pay button. A session is single use, so the button
  // gets a new one whenever the quantity changes or a payment ends.
  const [applePayOrder, setApplePayOrder] = useState<Order | undefined>(undefined);
  const [applePayRound, setApplePayRound] = useState(0);

  // The customer's saved cards, as the server lists them. `undefined` until it answers.
  const [cards, setCards] = useState<readonly HesabeSavedCard[] | undefined>(undefined);
  const [cardsError, setCardsError] = useState<string | undefined>(undefined);
  const hasCards = useRef(false);

  const total = Config.unitPrice * quantity;
  const isBusy = busy !== undefined;

  /** A step that failed before any payment existed, and how to run it again. */
  const fail = useCallback((title: string, error: unknown, retry: () => void) => {
    Alert.alert(title, described(error), [
      { text: 'Try again', onPress: retry },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }, []);

  // MARK: - Saved cards

  const loadCards = useCallback(async () => {
    try {
      setCards(await server.savedCards());
      hasCards.current = true;
      setCardsError(undefined);
    } catch (error) {
      // A list that was read once stays on screen: paying with a card still works.
      setCardsError(hasCards.current ? undefined : described(error));
    }
  }, []);

  // MARK: - Results

  const { find, add, update } = history;

  const setIsChecking = useCallback((id: string, isChecking: boolean) => {
    setChecking((ids) => {
      const next = new Set(ids);
      if (isChecking) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  /**
   * Has the server ask Hesabe about a payment. What the SDK reported travelled
   * through the customer's device, so only this answer may release an order.
   */
  const verify = useCallback(
    async (id: string) => {
      // A saved-card charge is already the server's own answer from Hesabe.
      const record = find(id);
      if (!record || record.charge || record.token === undefined) return;
      setIsChecking(id, true);
      try {
        const confirmation = await server.confirm(record.token);
        update(id, (kept) => ({ ...kept, confirmation, confirmationError: undefined }));
      } catch (error) {
        update(id, (kept) => ({
          ...kept,
          confirmation: undefined,
          confirmationError: described(error),
        }));
      } finally {
        setIsChecking(id, false);
      }
    },
    [find, update, setIsChecking],
  );

  /**
   * Opens the result screen for a payment that has just ended, then has the server
   * ask Hesabe about it.
   */
  const show = useCallback(
    (record: PaymentRecord) => {
      add(record);
      setPath([{ kind: 'result', id: record.id }]);
      void (async () => {
        await verify(record.id);
        // A payment can save a card, and a charge can be a card's last.
        await loadCards();
      })();
    },
    [add, verify, loadCards],
  );

  /** "Check status again": asks Hesabe from the device, then from the server. */
  const checkAgain = (id: string): void => {
    const token = find(id)?.token;
    if (token === undefined) return;
    setIsChecking(id, true);
    void (async () => {
      const result = await new HesabeClient(Config.environment).settle(token, {
        afterReturn: false,
      });
      // Still open: `recoverPayments()` asks again at the next launch.
      if (result.kind !== 'pending' && result.kind !== 'unconfirmed') {
        await HesabePendingPayments.resolve(token);
      }
      update(id, (kept) => applied(kept, result));
      await verify(id);
      await loadCards();
    })();
  };

  // A customer can pay in a banking app and never come back, and the system can close
  // the app during 3-D Secure. Hesabe is asked at every launch, and a payment it has
  // settled since opens as a result.
  const hasRecovered = useRef(false);
  useEffect(() => {
    if (hasRecovered.current) return;
    hasRecovered.current = true;
    void (async () => {
      const settled = await new HesabeClient(Config.environment).recoverPayments();
      const records = settled.map((result) => recordOfResult(result, { kind: 'recovered' }));
      const latest = records[records.length - 1];
      if (!latest) return;
      for (const record of records) add(record);
      setPath((shown) => (shown.length === 0 ? [{ kind: 'result', id: latest.id }] : shown));
      for (const record of records) await verify(record.id);
      await loadCards();
    })();
  }, [add, verify, loadCards]);

  useEffect(() => {
    void loadCards();
  }, [loadCards]);

  // MARK: - Checkout sheet

  /**
   * Asks the server for a session and hands it to the checkout sheet. The spinner is
   * on the button from the tap until the payment has a result, so no payment can be
   * started twice.
   */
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

  const finish = (result: PaymentResult): void => {
    setBusy(undefined);
    setSheetSession(null);
    const ended = attempt.current;
    if (!ended) return;
    attempt.current = undefined;
    show(recordOfResult(result, ended.flow, ended.order));
  };

  /**
   * A payment that did not go through starts again with a new session: a session is
   * single use. Apple Pay and a saved card start again from the home screen.
   */
  const retry = (record: PaymentRecord): (() => void) | undefined => {
    const { flow } = record;
    if (flow.kind !== 'checkout' && flow.kind !== 'addCard') return undefined;
    return () => {
      setPath([]);
      start(flow);
    };
  };

  const isPaying = (flow: Flow): boolean => busy?.kind === 'paying' && Flow.same(busy.flow, flow);

  const payButton = (
    title: string,
    methods: readonly PaymentMethod[],
    caption?: string,
  ): ReactElement => {
    const flow: Flow = { kind: 'checkout', methods };
    return (
      <PayButton
        title={title}
        {...(caption === undefined ? {} : { caption })}
        logos={methods}
        isBusy={isPaying(flow)}
        onPress={() => start(flow)}
      />
    );
  };

  // MARK: - Apple Pay

  useEffect(() => {
    if (!showsApplePay) return;
    let isCurrent = true;
    void (async () => {
      setApplePayOrder(undefined);
      try {
        const order = await server.createSession(quantity);
        if (isCurrent) setApplePayOrder(order);
      } catch (error) {
        if (!isCurrent) return;
        fail('Could not prepare Apple Pay', error, () => setApplePayRound((round) => round + 1));
      }
    })();
    return () => {
      isCurrent = false;
    };
  }, [quantity, applePayRound, fail]);

  // MARK: - Saved cards

  const charge = (card: HesabeSavedCard): void => {
    setBusy({ kind: 'charging', card: card.id });
    void (async () => {
      try {
        show(recordOfCharge(await server.charge(card, quantity), card));
      } catch (error) {
        show(recordOfUnansweredCharge(card, error));
      } finally {
        setBusy(undefined);
      }
    })();
  };

  const remove = (card: HesabeSavedCard): void => {
    setBusy({ kind: 'removing', card: card.id });
    void (async () => {
      try {
        await server.remove(card);
      } catch (error) {
        fail('Could not remove the card', error, () => remove(card));
      }
      setBusy(undefined);
      await loadCards();
    })();
  };

  /** "Pay KWD 0.250 with Mastercard •••• 0008?" */
  const askToCharge = (card: HesabeSavedCard): void => {
    Alert.alert(`Pay KWD ${hesabeAmount(total)} with ${card.displayName}?`, undefined, [
      { text: 'Pay', onPress: () => charge(card) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const askToRemove = (card: HesabeSavedCard): void => {
    Alert.alert(`Remove ${card.displayName}?`, undefined, [
      { text: 'Remove card', style: 'destructive', onPress: () => remove(card) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  // MARK: - Screens

  const back = useCallback(() => setPath((shown) => shown.slice(0, -1)), []);

  // Android's Back button goes back one screen, and leaves the app from the home screen.
  const isHome = path.length === 0;
  useEffect(() => {
    if (isHome) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => subscription.remove();
  }, [isHome, back]);

  const route = path[path.length - 1];
  const record =
    route?.kind === 'result' ? history.records.find((one) => one.id === route.id) : undefined;

  return (
    <View style={styles.app}>
      <Screen title="Hesabe Demo" hidden={!isHome}>
        <Form>
          <Section header="Your order" disabled={isBusy}>
            <Row>
              <Text style={[formStyles.text, styles.grow, { color: theme.label }]}>
                {`Sticker pack × ${quantity}`}
              </Text>
              <Stepper value={quantity} onChange={setQuantity} />
            </Row>
            <LabeledRow label="Total" value={`KWD ${hesabeAmount(total)}`} />
          </Section>

          <Section
            header="Pay"
            footer="A card is entered in Hesabe's card form, inside the app."
            disabled={isBusy}
          >
            {showsApplePay ? (
              applePayOrder ? (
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
              ) : (
                <Row style={styles.centered}>
                  <Spinner />
                </Row>
              )
            ) : null}
            {payButton('Choose a method', [
              PaymentMethod.knet,
              PaymentMethod.card,
              PaymentMethod.amex,
            ])}
            {payButton('KNET', [PaymentMethod.knet])}
            {payButton('Card', [PaymentMethod.card])}
            {payButton(
              'Indirect Method',
              [],
              "Opens Hesabe's hosted payment page, where the customer chooses the method.",
            )}
            <Row>
              <Text style={[formStyles.text, styles.grow, { color: theme.label }]}>
                Offer to save the card
              </Text>
              <Switch
                accessibilityLabel="Offer to save the card"
                value={offersCardSaving}
                onValueChange={setOffersCardSaving}
              />
            </Row>
          </Section>

          <SavedCardsSection
            cards={cards}
            loadError={cardsError}
            busyCard={
              busy?.kind === 'charging' || busy?.kind === 'removing' ? busy.card : undefined
            }
            isAdding={isPaying({ kind: 'addCard' })}
            disabled={isBusy}
            onPay={askToCharge}
            onRemove={askToRemove}
            onAdd={() => start({ kind: 'addCard' })}
            onReload={() => void loadCards()}
          />

          <Section>
            <LabeledRow
              label="Payment history"
              value={String(history.records.length)}
              onPress={() => setPath([{ kind: 'history' }])}
            />
          </Section>
        </Form>
      </Screen>

      {route?.kind === 'history' ? (
        <HistoryView
          records={history.records}
          onOpen={(opened) => setPath((shown) => [...shown, { kind: 'result', id: opened.id }])}
          onClear={history.clear}
          onBack={back}
        />
      ) : null}

      {record ? (
        <ResultView
          record={record}
          isChecking={checking.has(record.id)}
          onRetry={retry(record)}
          onCheckAgain={record.token === undefined ? undefined : () => checkAgain(record.id)}
          onDone={back}
        />
      ) : null}

      <HesabeCheckoutSheet
        session={sheetSession}
        configuration={Config.hesabe}
        methods={sheetMethods}
        onResult={finish}
      />
    </View>
  );
}

/** Two buttons that take the quantity down and up, from 1 to 20. */
function Stepper(props: {
  readonly value: number;
  readonly onChange: (value: number) => void;
}): ReactElement {
  const theme = useTheme();
  const button = (label: string, mark: string, next: number): ReactElement => {
    const isEnabled = next >= 1 && next <= 20;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !isEnabled }}
        disabled={!isEnabled}
        onPress={() => props.onChange(next)}
        style={styles.step}
      >
        <Text style={[styles.stepMark, { color: isEnabled ? theme.label : theme.secondaryLabel }]}>
          {mark}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={[styles.stepper, { backgroundColor: theme.fill }]}>
      {button('Decrement', '−', props.value - 1)}
      <View style={[styles.stepDivider, { backgroundColor: theme.separator }]} />
      {button('Increment', '+', props.value + 1)}
    </View>
  );
}

function described(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const styles = StyleSheet.create({
  app: {
    flex: 1,
  },
  grow: {
    flex: 1,
  },
  centered: {
    justifyContent: 'center',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
  },
  step: {
    width: 46,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepMark: {
    fontSize: 22,
    lineHeight: 26,
  },
  stepDivider: {
    width: StyleSheet.hairlineWidth,
    height: 18,
  },
});
