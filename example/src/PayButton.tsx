import { HesabeMethodLogo, type PaymentMethod } from '@hesabe-pay/react-native';
import type { ReactElement } from 'react';
import { Text, View } from 'react-native';

import { formStyles, Row, Spinner } from './Form';
import { useTheme } from './theme';

/**
 * A row that starts something on a server and says so at once: the spinner is inside
 * the button from the tap, so the customer never wonders whether the tap worked.
 *
 * The view that owns it disables it while anything is in flight, which is what keeps a
 * second tap from starting a second payment.
 */
export function PayButton(props: {
  readonly title: string;
  /** One line under the title saying what the button does. */
  readonly caption?: string;
  /** The methods the button pays with. Their logos close the row. */
  readonly logos?: readonly PaymentMethod[];
  readonly isBusy: boolean;
  readonly onPress: () => void;
}): ReactElement {
  const theme = useTheme();
  return (
    <Row onPress={props.onPress}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[formStyles.text, { color: theme.tint }]}>{props.title}</Text>
        {props.caption !== undefined ? (
          <Text style={[formStyles.footnote, { color: theme.secondaryLabel }]}>
            {props.caption}
          </Text>
        ) : null}
      </View>
      {/* The spinner takes the logos' place, so the row never outgrows the screen. */}
      {props.isBusy ? (
        <Spinner />
      ) : (
        (props.logos ?? []).map((method) => <HesabeMethodLogo key={method} method={method} />)
      )}
    </Row>
  );
}
