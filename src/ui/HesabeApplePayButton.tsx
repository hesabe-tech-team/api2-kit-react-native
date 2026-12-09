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
  PaymentMethod,
  type HesabeConfiguration,
  type HesabeSession,
  type PaymentResult,
} from '../core';
import {
  applePayCancelURL,
  applePayPageURL,
  type HesabeApplePayButtonStyle,
  type HesabeApplePayButtonType,
} from './applePayPage';
import { ApplePayPayment } from './applePayPayment';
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
   *
   * A payment that is being charged is reported here even when the button has left
   * the screen by then, or has been given another session: keep the callback free of
   * anything that needs the screen.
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

function Button(props: HesabeApplePayButtonProps & { readonly onRetry: () => void }): ReactElement {
  const { configuration, onResult } = props;
  // The session this button was made for. The button is keyed by the session's `data`,
  // so a new object here is the same session, and reading it again would be a second
  // `checkout-details` in the middle of a payment.
  const [session] = useState(props.session);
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
  const payment = useRef<ApplePayPayment | undefined>(undefined);

  // The app's callback as of the latest render. The result can arrive after the
  // button has gone, and it is then still the app's to hear.
  const report = useRef(onResult);
  useEffect(() => {
    report.current = onResult;
  }, [onResult]);

  useEffect(() => {
    payment.current?.attach();
    return () => {
      // A payment being charged is not stopped: `ApplePayPayment` settles it and
      // reports it without the button.
      payment.current?.detach();
    };
  }, []);

  // MARK: - Loading

  useEffect(() => {
    // Once Hesabe is charging, the payment is a navigation inside the page. A prop
    // that changes then neither reads the session again nor loads the page again.
    if (payment.current?.isUnderWay) return undefined;
    let isCurrent = true;
    void (async () => {
      try {
        if (page === undefined) throw new Error('applePayPageURL is not set');
        const details = await new HesabeClient(environment).details(session);
        if (!isCurrent) return;
        if (!details.applePayMethods.includes(method)) {
          throw new Error(`Apple Pay type ${method} is not enabled for this session`);
        }
        // One payment per session, however often this effect runs.
        payment.current ??= new ApplePayPayment(
          details.token,
          new HesabeClient(environment),
          (result) => report.current(result),
          () => setPhase({ kind: 'done' }),
        );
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

  const handle = useCallback((event: ApplePayButtonEvent) => {
    switch (event.kind) {
      case 'ready':
      case 'cancelled':
        setPhase({ kind: 'ready' });
        break;
      case 'failed':
        setPhase({ kind: 'failed', message: event.message });
        break;
      case 'processing':
        setPhase({ kind: 'processing' });
        payment.current?.processing();
        break;
      case 'returned':
      case 'lost':
        setPhase({ kind: 'processing' });
        void payment.current?.ended();
        break;
    }
  }, []);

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
