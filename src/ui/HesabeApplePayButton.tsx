import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  HesabeClient,
  HesabePendingPayments,
  PaymentMethod,
  PendingPayment,
  type HesabeConfiguration,
  type HesabeSession,
  type PaymentResult,
} from '../core';
import { trackPendingPayment } from '../core/HesabePendingPayments';
import {
  applePayCancelURL,
  applePayPageURL,
  type HesabeApplePayButtonStyle,
  type HesabeApplePayButtonType,
} from './applePayPage';
import { ApplePayWebButton, type ApplePayButtonEvent } from './ApplePayWebButton';
import { deviceLanguage } from './deviceLanguage';
import { HesabeStrings, isRightToLeft } from './HesabeStrings';
import { usePalette } from './palette';

export type { HesabeApplePayButtonStyle, HesabeApplePayButtonType } from './applePayPage';

export interface HesabeApplePayButtonProps {
  /** A session your server created. */
  readonly session: HesabeSession;
  readonly configuration: HesabeConfiguration;
  /**
   * The Apple Pay payment type enabled on your account: 11 is KNET debit, 13 is KNET
   * international, 9 is MPGS. KNET debit when left out.
   */
  readonly method?: PaymentMethod | undefined;
  /** The wording on the button. `buy` when left out. */
  readonly buttonType?: HesabeApplePayButtonType | undefined;
  /** The colours of the button. `automatic` when left out. */
  readonly buttonStyle?: HesabeApplePayButtonStyle | undefined;
  /** 8 when left out. */
  readonly cornerRadius?: number | undefined;
  /** 50 when left out. */
  readonly height?: number | undefined;
  readonly strings?: HesabeStrings | undefined;
  /**
   * Called once, after Hesabe has been asked how the payment ended. Closing the Apple
   * Pay sheet is not a result: the button stays ready.
   */
  readonly onResult: (result: PaymentResult) => void;
  /** Where the button sits in your screen: margins, width, alignment. */
  readonly style?: StyleProp<ViewStyle> | undefined;
}

/**
 * An Apple Pay button that sits in your own screen and pays one session. iOS only: on
 * Android it draws nothing.
 *
 * The button is WebKit's, drawn by the hosted page in a web view the size of the
 * button, because Apple Pay through Hesabe starts on a registered web domain.
 * Everything around it is React Native: a stand-in while the page loads, a dimmed
 * press, a "Processing" state while Hesabe charges, a retry.
 *
 * A session is single use. Give the button a new session for the next payment.
 */
export function HesabeApplePayButton(props: HesabeApplePayButtonProps): ReactElement | null {
  const [loads, setLoads] = useState(0);
  if (Platform.OS !== 'ios') return null;
  // A new session, and a retry, start the button again from its first state.
  return (
    <Button
      key={`${props.session.data}:${loads}`}
      {...props}
      onRetry={() => setLoads((count) => count + 1)}
    />
  );
}

type Phase =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready' }
  | { readonly kind: 'processing' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'done' };

/** How long the button waits for Hesabe's redirect before it asks Hesabe itself. */
const RETURN_TIMEOUT = 45_000;

function Button(props: HesabeApplePayButtonProps & { readonly onRetry: () => void }): ReactElement {
  const { session, configuration, onResult } = props;
  const method = props.method ?? PaymentMethod.applePayKNETDebit;
  const buttonType = props.buttonType ?? 'buy';
  const buttonStyle = props.buttonStyle ?? 'automatic';
  const { environment, applePayPageURL: page, returnURLs } = configuration;
  const palette = usePalette();
  const isDark = useColorScheme() === 'dark';
  const [strings] = useState(() => props.strings ?? HesabeStrings.automatic);

  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [pageURL, setPageURL] = useState<string | undefined>(undefined);
  const [isPressed, setIsPressed] = useState(false);
  const token = useRef<string | undefined>(undefined);
  const isProcessing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      // A payment still in flight keeps its token, and `recoverPayments()` reports it
      // at the next launch.
      isMounted.current = false;
      stop(timer.current);
    };
  }, []);

  // MARK: - Loading

  useEffect(() => {
    let isCurrent = true;
    void (async () => {
      try {
        if (page === undefined) throw new Error('applePayPageURL is not set');
        const details = await new HesabeClient(environment).details(session);
        if (!isCurrent) return;
        if (!details.applePayMethods.includes(method)) {
          throw new Error(`Apple Pay type ${method} is not enabled for this session`);
        }
        token.current = details.token;
        setPageURL(
          applePayPageURL(page, {
            session,
            environment,
            method,
            buttonType,
            buttonStyle,
            language: deviceLanguage(),
          }),
        );
      } catch (error) {
        if (!isCurrent) return;
        setPhase({
          kind: 'failed',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })();
    return () => {
      isCurrent = false;
    };
  }, [session, environment, page, method, buttonType, buttonStyle]);

  // MARK: - Events

  /** Reports once per session: the timeout and the return can both arrive. */
  const settle = useCallback(async () => {
    const paying = token.current;
    if (!isProcessing.current || paying === undefined) return;
    token.current = undefined;
    stop(timer.current);
    const result = await new HesabeClient(environment).settle(paying, { afterReturn: true });
    // A pending or unconfirmed payment is left for recoverPayments() at the next launch.
    if (result.kind === 'paid' || result.kind === 'cardSaved' || result.kind === 'failed') {
      await HesabePendingPayments.resolve(paying);
    }
    if (!isMounted.current) return;
    isProcessing.current = false;
    setPhase({ kind: 'done' });
    onResult(result);
  }, [environment, onResult]);

  const handle = useCallback(
    (event: ApplePayButtonEvent) => {
      switch (event.kind) {
        case 'ready':
        case 'cancelled':
          setPhase({ kind: 'ready' });
          break;
        case 'failed':
          setPhase({ kind: 'failed', message: event.message });
          break;
        case 'processing':
          isProcessing.current = true;
          setPhase({ kind: 'processing' });
          if (token.current === undefined) break;
          void trackPendingPayment(new PendingPayment(token.current, environment));
          // Hesabe redirects within seconds. If it never does, ask Hesabe and
          // stop spinning: by now the card may have been charged.
          timer.current = setTimeout(() => void settle(), RETURN_TIMEOUT);
          break;
        case 'returned':
        case 'lost':
          isProcessing.current = true;
          setPhase({ kind: 'processing' });
          void settle();
          break;
      }
    },
    [environment, settle],
  );

  const frame: StyleProp<ViewStyle> = [
    styles.frame,
    { height: props.height ?? 50, borderRadius: props.cornerRadius ?? 8 },
    props.style,
  ];

  if (phase.kind === 'failed') {
    // The same footprint as the button: a retry that says what went wrong.
    return (
      <Pressable
        accessibilityRole="button"
        onPress={props.onRetry}
        style={[frame, styles.row, { backgroundColor: palette.fill }]}
      >
        <Text numberOfLines={1} style={[styles.retry, { color: palette.tint }]}>
          {`↻  ${strings.tryAgain} · ${phase.message}`}
        </Text>
      </Pressable>
    );
  }

  // The stand-in takes the colour the page will draw the button in.
  const isWhite = buttonStyle === 'automatic' ? isDark : buttonStyle !== 'black';
  const isWaiting = phase.kind === 'loading' || phase.kind === 'done';
  return (
    <View style={[frame, { direction: isRightToLeft(strings) ? 'rtl' : 'ltr' }]}>
      {/* Under the web view until it has drawn, so the slot never shows a hole. */}
      <View
        style={[
          styles.fill,
          { backgroundColor: isWhite ? '#FFFFFF' : '#000000', opacity: isWaiting ? 0.5 : 0 },
        ]}
      />

      {pageURL !== undefined && phase.kind !== 'done' ? (
        // Stays mounted while processing: the payment is a navigation inside it.
        <View
          style={[styles.fill, { opacity: phase.kind === 'ready' ? (isPressed ? 0.6 : 1) : 0 }]}
          pointerEvents={phase.kind === 'ready' ? 'auto' : 'none'}
          // WebKit's button has no pressed state; this one dims under the finger.
          onTouchStart={() => setIsPressed(true)}
          onTouchEnd={() => setIsPressed(false)}
          onTouchCancel={() => setIsPressed(false)}
        >
          <ApplePayWebButton
            pageURL={pageURL}
            returnURLs={returnURLs}
            cancelURL={applePayCancelURL(pageURL)}
            onEvent={handle}
          />
        </View>
      ) : null}

      {phase.kind === 'processing' ? (
        <View style={[styles.fill, styles.row, { backgroundColor: palette.fill }]}>
          <ActivityIndicator size="small" color={palette.secondaryLabel} />
          <Text style={[styles.processing, { color: palette.label }]}>{strings.processing}</Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Stops a timer that may not have been started. React Native 0.81 types
 * `clearTimeout` as taking a number, so `undefined` is kept away from it.
 */
function stop(timer: ReturnType<typeof setTimeout> | undefined): void {
  if (timer !== undefined) clearTimeout(timer);
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 12,
  },
  retry: {
    fontSize: 17,
  },
  processing: {
    fontSize: 17,
    fontWeight: '500',
  },
});
