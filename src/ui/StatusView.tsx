import { useEffect, type ReactElement } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { usePalette } from './palette';

/** What the status view shows. */
export type Status =
  /** A spinner over one line saying what the customer is waiting for. */
  | { readonly kind: 'loading'; readonly message: string }
  /** The settled outcome, the way a card terminal shows its result before printing. */
  | { readonly kind: 'result'; readonly succeeded: boolean; readonly message: string }
  /** What went wrong, with a button that runs `onRetry`. */
  | {
      readonly kind: 'failure';
      readonly message: string;
      readonly retryTitle: string;
      readonly onRetry: () => void;
    };

/**
 * The SDK's one full-screen status: a loader with a line of text, a settled result, or
 * a failure with a way to try again. The sheet shows it while it reads the session,
 * while a payment page opens, and while Hesabe is asked how the payment ended, so the
 * customer never looks at a screen that does not answer a tap.
 */
export function StatusView(props: {
  readonly status: Status;
  readonly style?: StyleProp<ViewStyle>;
}): ReactElement {
  const { status } = props;
  const palette = usePalette();

  const spoken = status.kind === 'loading' ? undefined : status.message;
  useEffect(() => {
    if (spoken !== undefined) AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);

  return (
    <View style={[styles.cover, { backgroundColor: palette.background }, props.style]}>
      {status.kind === 'result' ? (
        <ResultIcon
          succeeded={status.succeeded}
          color={status.succeeded ? palette.success : palette.warning}
        />
      ) : null}
      {status.kind === 'loading' ? (
        <ActivityIndicator size="large" color={palette.secondaryLabel} />
      ) : null}
      <Text style={[styles.label, { color: palette.label }]}>{status.message}</Text>
      {status.kind === 'failure' ? (
        <Pressable
          accessibilityRole="button"
          onPress={status.onRetry}
          style={({ pressed }) => [
            styles.retry,
            { backgroundColor: palette.tint, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Text style={styles.retryTitle}>{status.retryTitle}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A filled circle with a tick, or with an exclamation mark. Drawn, so it needs no font. */
function ResultIcon(props: { readonly succeeded: boolean; readonly color: string }): ReactElement {
  return (
    <View style={[styles.icon, { backgroundColor: props.color }]}>
      {props.succeeded ? (
        <View style={styles.tick} />
      ) : (
        <>
          <View style={styles.markBar} />
          <View style={styles.markDot} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 16,
  },
  label: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  retry: {
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  retryTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Two sides of a box turned 45 degrees make the tick. It is drawn left to right in
  // every language: React Native would otherwise mirror it in a right-to-left app.
  tick: {
    direction: 'ltr',
    width: 15,
    height: 27,
    marginTop: -5,
    borderColor: '#FFFFFF',
    borderEndWidth: 5,
    borderBottomWidth: 5,
    transform: [{ rotate: '45deg' }],
  },
  markBar: {
    width: 5,
    height: 22,
    borderRadius: 2.5,
    backgroundColor: '#FFFFFF',
  },
  markDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 5,
    backgroundColor: '#FFFFFF',
  },
});
