import { HesabeMethodLogo, PaymentMethod, type HesabeSavedCard } from '@hesabe-pay/react-native';
import { useState, type ReactElement } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ButtonRow, formStyles, LabeledRow, Note, Row, Section, Spinner } from './Form';
import { PayButton } from './PayButton';
import { useTheme } from './theme';

/**
 * The customer's saved cards: pay with one, remove one, add one. The cards belong to
 * your server, so every action here is a request to it, and each shows a spinner on
 * the row it was asked from.
 */
export function SavedCardsSection(props: {
  /** `undefined` until the server has answered. */
  readonly cards: readonly HesabeSavedCard[] | undefined;
  /** Why the list could not be read. */
  readonly loadError: string | undefined;
  /** The card being charged or removed. */
  readonly busyCard: number | undefined;
  /** True while the session for a new card is being created. */
  readonly isAdding: boolean;
  readonly disabled: boolean;
  readonly onPay: (card: HesabeSavedCard) => void;
  readonly onRemove: (card: HesabeSavedCard) => void;
  readonly onAdd: () => void;
  readonly onReload: () => void;
}): ReactElement {
  const { cards } = props;
  const theme = useTheme();
  // Editing swaps "tap to pay" for a Remove button on every card.
  const [isEditing, setIsEditing] = useState(false);

  return (
    <Section
      header="Saved cards"
      accessory={
        cards !== undefined && cards.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={() => setIsEditing((editing) => !editing)}
          >
            <Text style={[formStyles.footnote, { color: theme.tint }]}>
              {isEditing ? 'Done' : 'Edit'}
            </Text>
          </Pressable>
        ) : undefined
      }
      footer="Tap a card to pay with it. The server charges it: no page, no 3-D Secure."
      disabled={props.disabled}
    >
      {cards?.length === 0 ? (
        <Note>No saved cards yet. Add one to pay without typing it again.</Note>
      ) : null}
      {cards?.map((card) => (
        <Row key={card.id} onPress={isEditing ? undefined : () => props.onPay(card)}>
          <SavedCardRow card={card} />
          {props.busyCard === card.id ? (
            <Spinner />
          ) : isEditing ? (
            <Pressable accessibilityRole="button" hitSlop={12} onPress={() => props.onRemove(card)}>
              <Text style={[formStyles.text, { color: theme.destructive }]}>Remove</Text>
            </Pressable>
          ) : null}
        </Row>
      ))}
      {cards === undefined && props.loadError !== undefined ? <Note>{props.loadError}</Note> : null}
      {cards === undefined && props.loadError !== undefined ? (
        <ButtonRow title="Try again" onPress={props.onReload} />
      ) : null}
      {cards === undefined && props.loadError === undefined ? (
        <LabeledRow label="Loading your cards…">
          <Spinner />
        </LabeledRow>
      ) : null}
      <PayButton title="Add a card" isBusy={props.isAdding} onPress={props.onAdd} />
    </Section>
  );
}

/**
 * One saved card: Hesabe's card logo, the scheme and the last four digits, then the
 * expiry.
 */
function SavedCardRow(props: { readonly card: HesabeSavedCard }): ReactElement {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <HesabeMethodLogo method={PaymentMethod.card} />
      <View style={{ gap: 2 }}>
        <Text style={[formStyles.text, { color: theme.label }]}>{props.card.displayName}</Text>
        <Text style={[formStyles.footnote, { color: theme.secondaryLabel }]}>
          {`Expires ${props.card.expiry}`}
        </Text>
      </View>
    </View>
  );
}
