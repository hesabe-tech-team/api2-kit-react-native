import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Outcome } from './PaymentRecord';

/** How each result looks and reads. */
export const outcomes: {
  readonly [outcome in Outcome]: {
    readonly title: string;
    readonly color: string;
    /** The mark inside the circle. */
    readonly mark: string;
    /** What the result means for the customer's money. */
    readonly meaning: string;
  };
} = {
  paid: {
    title: 'Payment successful',
    color: '#34C759',
    mark: '✓',
    meaning: 'Hesabe confirms the payment.',
  },
  cardSaved: {
    title: 'Card saved',
    color: '#007AFF',
    mark: '✓',
    meaning: 'Hesabe stored the card and charged nothing.',
  },
  failed: {
    title: 'Payment failed',
    color: '#FF3B30',
    mark: '×',
    meaning: 'Hesabe recorded the attempt and it did not go through. Nothing was charged.',
  },
  pending: {
    title: 'Pending',
    color: '#FF9500',
    mark: '…',
    meaning: 'Hesabe has the payment and has not settled it. Do not pay again yet.',
  },
  canceled: {
    title: 'Canceled',
    color: '#8E8E93',
    mark: '–',
    meaning: 'The payment was closed and Hesabe has no transaction. Nothing was charged.',
  },
  unconfirmed: {
    title: 'Could not confirm',
    color: '#AF52DE',
    mark: '?',
    meaning: 'Hesabe could not be asked how it ended. The customer may have been charged.',
  },
  notStarted: {
    title: 'Could not start',
    color: '#A2845E',
    mark: '!',
    meaning: 'The payment never started. Nothing was charged.',
  },
};

/** The result's mark on a circle of the result's colour. */
export function OutcomeIcon(props: {
  readonly outcome: Outcome;
  readonly size: number;
}): ReactElement {
  const { color, mark } = outcomes[props.outcome];
  const { size } = props;
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
      ]}
    >
      <Text style={[styles.mark, { fontSize: size * 0.6, lineHeight: size * 0.8 }]}>{mark}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: {
    color: '#FFFFFF',
    fontWeight: '700',
    textAlign: 'center',
  },
});
