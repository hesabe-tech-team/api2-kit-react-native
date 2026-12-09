import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Form, formStyles, Row, Section } from './Form';
import { OutcomeIcon, outcomes } from './Outcome';
import { Flow, type PaymentRecord } from './PaymentRecord';
import { Screen } from './Screen';
import { useTheme } from './theme';

/** Every result the demo has shown, newest first. A row reopens its result screen. */
export function HistoryView(props: {
  readonly records: readonly PaymentRecord[];
  readonly onOpen: (record: PaymentRecord) => void;
  readonly onClear: () => void;
  readonly onBack: () => void;
}): ReactElement {
  const { records } = props;
  const theme = useTheme();
  const isEmpty = records.length === 0;

  return (
    <Screen
      title="Payment history"
      onBack={props.onBack}
      accessory={
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isEmpty }}
          disabled={isEmpty}
          hitSlop={12}
          onPress={props.onClear}
        >
          <Text
            style={[formStyles.text, { color: isEmpty ? theme.secondaryLabel : theme.destructive }]}
          >
            Clear
          </Text>
        </Pressable>
      }
    >
      {isEmpty ? (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: theme.label }]}>No payments yet</Text>
          <Text style={[styles.emptyNote, { color: theme.secondaryLabel }]}>
            Every result is kept here, so it can be opened again.
          </Text>
        </View>
      ) : (
        <Form>
          <Section>
            {records.map((record) => (
              <Row key={record.id} onPress={() => props.onOpen(record)}>
                <OutcomeIcon outcome={record.outcome} size={28} />
                <View style={styles.summary}>
                  <Text style={[formStyles.text, { color: theme.label }]}>
                    {outcomes[record.outcome].title}
                  </Text>
                  <Text style={[formStyles.footnote, { color: theme.secondaryLabel }]}>
                    {summary(record)}
                  </Text>
                </View>
              </Row>
            ))}
          </Section>
        </Form>
      )}
    </Screen>
  );
}

/** `KNET · KWD 0.250 · 23 Nov 2026, 14:02` */
function summary(record: PaymentRecord): string {
  return [
    Flow.title(record.flow),
    record.amount === undefined ? undefined : `KWD ${record.amount}`,
    formatted(record.date),
  ]
    .filter((part) => part !== undefined)
    .join(' · ');
}

function formatted(date: number): string {
  try {
    return new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    // An engine without these styles still shows when the payment was.
    return new Date(date).toISOString();
  }
}

const styles = StyleSheet.create({
  summary: {
    flex: 1,
    gap: 2,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 32,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: '700',
  },
  emptyNote: {
    fontSize: 15,
    textAlign: 'center',
  },
});
