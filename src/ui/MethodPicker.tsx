import { useState, type ReactElement } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PaymentMethod } from '../core';
import { HesabeMethodLogo } from './HesabeLogos';
import { usePalette } from './palette';

/**
 * The native list of payment methods, shown when the app offers more than one. Each
 * row is the method's name beside Hesabe's logo for it.
 */
export function MethodPicker(props: {
  readonly methods: readonly PaymentMethod[];
  /** The amount above the list, `KWD 1.000`. */
  readonly amount: string;
  readonly rightToLeft: boolean;
  /** Called once, with the method tapped. */
  readonly onChoice: (method: PaymentMethod) => void;
}): ReactElement {
  const palette = usePalette();
  const [chosen, setChosen] = useState<PaymentMethod | undefined>(undefined);

  const choose = (method: PaymentMethod): void => {
    if (chosen !== undefined) return;
    // The row answers the tap at once, and no second row can be tapped while the
    // payment page opens.
    setChosen(method);
    props.onChoice(method);
  };

  return (
    <ScrollView
      style={{ backgroundColor: palette.groupedBackground }}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.amount, { color: palette.secondaryLabel }]}>{props.amount}</Text>
      <View style={[styles.group, { backgroundColor: palette.cell }]}>
        {props.methods.map((method, index) => (
          <Pressable
            key={method}
            accessibilityRole="button"
            disabled={chosen !== undefined}
            onPress={() => choose(method)}
            style={({ pressed }) => [
              styles.row,
              pressed ? { backgroundColor: palette.fill } : null,
            ]}
          >
            <HesabeMethodLogo method={method} />
            <View
              style={[
                styles.rowBody,
                index > 0
                  ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.separator }
                  : null,
              ]}
            >
              <Text numberOfLines={1} style={[styles.name, { color: palette.label }]}>
                {PaymentMethod.displayName(method)}
              </Text>
              <View style={styles.spacer} />
              {chosen === method ? (
                <ActivityIndicator size="small" color={palette.secondaryLabel} />
              ) : (
                <View
                  style={[
                    styles.chevron,
                    { borderColor: palette.secondaryLabel },
                    { transform: [{ rotate: props.rightToLeft ? '-45deg' : '45deg' }] },
                  ]}
                />
              )}
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
  },
  amount: {
    fontSize: 15,
    marginBottom: 8,
    marginHorizontal: 16,
  },
  group: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingStart: 16,
    gap: 12,
  },
  rowBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingEnd: 16,
  },
  name: {
    flexShrink: 1,
    fontSize: 17,
  },
  spacer: {
    flex: 1,
  },
  // Two sides of a small box, turned to point the way the list reads. The side is
  // named `End`, not `Right`: React Native swaps left and right in a right-to-left app,
  // and the sheet can read the other way from the app around it.
  chevron: {
    width: 8,
    height: 8,
    borderTopWidth: 2,
    borderEndWidth: 2,
    opacity: 0.6,
  },
});
