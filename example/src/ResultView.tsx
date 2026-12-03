import { HesabeMethodLogo, PaymentMethod } from '@hesabe-pay/react-native';
import * as Clipboard from 'expo-clipboard';
import { useState, type ReactElement } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ButtonRow, Form, formStyles, LabeledRow, Note, Row, Section, Spinner } from './Form';
import { OutcomeIcon, outcomes } from './Outcome';
import { PayButton } from './PayButton';
import {
  Flow,
  methodOf,
  sdkReport,
  serverReport,
  verdictOf,
  type PaymentRecord,
} from './PaymentRecord';
import { Screen } from './Screen';
import { useTheme } from './theme';

/** One labelled value. Those Hesabe gave nothing for are left off the screen. */
interface Detail {
  readonly label: string;
  readonly value: string | undefined;
  /** The payment method whose logo sits beside the value. */
  readonly logo?: PaymentMethod | undefined;
}

/**
 * The screen every payment ends on: how it ended, what Hesabe recorded, whether the
 * server agrees, and Hesabe's answers in full.
 */
export function ResultView(props: {
  readonly record: PaymentRecord;
  /** True while Hesabe is being asked about this payment. */
  readonly isChecking: boolean;
  /**
   * Starts the same payment again with a new session. `undefined` when the home screen
   * is where it starts again.
   */
  readonly onRetry: (() => void) | undefined;
  /**
   * Asks Hesabe again, from the device and from the server. `undefined` when there is
   * no token to ask by.
   */
  readonly onCheckAgain: (() => void) | undefined;
  readonly onDone: () => void;
}): ReactElement {
  const { record } = props;
  const { transaction, charge } = record;
  const theme = useTheme();
  const outcome = outcomes[record.outcome];
  const method = methodOf(record);

  const paymentDetails: Detail[] = [
    { label: 'Amount', value: record.amount === undefined ? undefined : `KWD ${record.amount}` },
    {
      label: 'Method',
      value:
        transaction?.paymentType ??
        (method === undefined ? undefined : PaymentMethod.displayName(method)),
      logo: method,
    },
    {
      label: 'Card',
      value:
        transaction?.maskedCard ??
        (record.flow.kind === 'savedCard' ? record.flow.name : undefined),
    },
    { label: 'Order reference', value: record.reference },
    { label: 'Payment ID', value: transaction?.paymentID ?? charge?.paymentId },
    { label: 'Transaction ID', value: transaction?.transactionID ?? charge?.transactionId },
    { label: 'Payment token', value: record.token },
    // Hesabe's own clock, which is Kuwait time with no zone.
    { label: 'Date and time', value: transaction?.datetime ?? charge?.paidOn },
    { label: 'Started with', value: Flow.title(record.flow) },
  ];

  const gatewayDetails: Detail[] = [
    { label: 'Status', value: transaction?.status },
    { label: 'Result code', value: charge?.status },
    { label: 'Auth code', value: transaction?.authCode ?? charge?.auth },
    { label: 'Track ID', value: transaction?.trackID ?? charge?.trackId },
    { label: 'Terminal', value: transaction?.terminal },
    { label: 'Card type', value: transaction?.cardType },
    { label: 'Response message', value: record.message },
  ];

  const answers: Detail[] = [
    { label: "Hesabe's answer to the SDK", value: transaction?.rawJSON },
    {
      label: "Hesabe's answer to the server",
      value: record.confirmation?.transaction?.rawJSON ?? charge?.raw,
    },
  ].filter((answer) => answer.value !== undefined);

  // The SDK's answer travelled through the customer's device. The server's did not,
  // so the two are shown apart and only the server's may release an order.
  const serverAnswer = serverReport(record);
  const verdict = verdictOf(record);
  const verdictColor =
    verdict.agrees === true
      ? '#34C759'
      : verdict.agrees === false
        ? '#FF3B30'
        : theme.secondaryLabel;

  const canRetry =
    record.outcome === 'failed' || record.outcome === 'canceled' || record.outcome === 'notStarted';
  const canCheckAgain = record.outcome === 'pending' || record.outcome === 'unconfirmed';

  return (
    <Screen title="Result" onBack={props.onDone}>
      <Form>
        <Section>
          <View style={styles.header} accessible>
            <OutcomeIcon outcome={record.outcome} size={56} />
            <Text style={[styles.title, { color: theme.label }]}>{outcome.title}</Text>
            <Text style={[styles.meaning, { color: theme.secondaryLabel }]}>{outcome.meaning}</Text>
          </View>
        </Section>

        <Section header="Payment details">{rows(paymentDetails)}</Section>

        <Section header="Bank and gateway details">
          {known(gatewayDetails).length === 0 ? (
            <Note>Hesabe has no transaction for this session.</Note>
          ) : null}
          {rows(gatewayDetails)}
        </Section>

        <Section header="Verification">
          <Report title="What the SDK reported" answer={sdkReport(record)} />
          {serverAnswer !== undefined ? (
            <Report title="What the server confirmed with Hesabe" answer={serverAnswer} />
          ) : props.isChecking ? (
            <LabeledRow label="What the server confirmed with Hesabe">
              <Spinner />
            </LabeledRow>
          ) : (
            <Report
              title="What the server confirmed with Hesabe"
              answer="Not asked: there is no token to ask by"
            />
          )}
          <Row>
            <Text style={[formStyles.text, { color: verdictColor }]}>{verdict.text}</Text>
          </Row>
        </Section>

        <Section header="Raw response">
          {answers.length === 0 ? <Note>Hesabe sent nothing about this payment.</Note> : null}
          {answers.map((answer) => (
            <RawResponse key={answer.label} title={answer.label} json={answer.value ?? ''} />
          ))}
        </Section>

        <Section>
          {canRetry && props.onRetry ? (
            <ButtonRow title="Try again" onPress={props.onRetry} />
          ) : null}
          {canCheckAgain && props.onCheckAgain ? (
            <View
              style={props.isChecking ? styles.checking : null}
              pointerEvents={props.isChecking ? 'none' : 'auto'}
            >
              <PayButton
                title="Check status again"
                isBusy={props.isChecking}
                onPress={props.onCheckAgain}
              />
            </View>
          ) : null}
          <ButtonRow title="Done" onPress={props.onDone} />
        </Section>
      </Form>
    </Screen>
  );
}

function known(details: readonly Detail[]): Detail[] {
  return details.filter((detail) => detail.value !== undefined && detail.value !== '');
}

/** One row for each detail Hesabe gave a value for. */
function rows(details: readonly Detail[]): ReactElement[] {
  return known(details).map((detail) => <DetailRow key={detail.label} detail={detail} />);
}

function DetailRow(props: { readonly detail: Detail }): ReactElement {
  const { detail } = props;
  const theme = useTheme();
  return (
    <LabeledRow label={detail.label}>
      {detail.logo !== undefined ? <HesabeMethodLogo method={detail.logo} /> : null}
      <Text selectable style={[formStyles.text, styles.value, { color: theme.secondaryLabel }]}>
        {detail.value}
      </Text>
    </LabeledRow>
  );
}

function Report(props: { readonly title: string; readonly answer: string }): ReactElement {
  const theme = useTheme();
  return (
    <Row>
      <View style={styles.report}>
        <Text style={[formStyles.footnote, { color: theme.secondaryLabel }]}>{props.title}</Text>
        <Text style={[formStyles.text, { color: theme.label }]}>{props.answer}</Text>
      </View>
    </Row>
  );
}

/** One of Hesabe's answers as JSON, folded away until a developer asks for it. */
function RawResponse(props: { readonly title: string; readonly json: string }): ReactElement {
  const theme = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <View>
      <Row onPress={() => setIsOpen((open) => !open)}>
        <Text style={[formStyles.text, styles.rawTitle, { color: theme.label }]}>
          {props.title}
        </Text>
        <Text style={[formStyles.text, { color: theme.secondaryLabel }]}>{isOpen ? '−' : '+'}</Text>
      </Row>
      {isOpen ? (
        <View style={styles.raw}>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => void Clipboard.setStringAsync(props.json)}
          >
            <Text style={[formStyles.text, { color: theme.tint }]}>Copy</Text>
          </Pressable>
          <Text selectable style={[styles.json, { color: theme.label }]}>
            {props.json}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  meaning: {
    fontSize: 15,
    textAlign: 'center',
  },
  value: {
    flexShrink: 1,
    textAlign: 'right',
  },
  report: {
    flex: 1,
    gap: 2,
  },
  rawTitle: {
    flex: 1,
  },
  raw: {
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  json: {
    fontSize: 12,
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  checking: {
    opacity: 0.5,
  },
});
