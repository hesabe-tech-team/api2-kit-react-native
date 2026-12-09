import { Children, type ReactElement, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useTheme } from './theme';

/** A scrolling page of grouped sections, the shape of a settings screen. */
export function Form(props: { readonly children: ReactNode }): ReactElement {
  const theme = useTheme();
  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.form}
      keyboardShouldPersistTaps="handled"
    >
      {props.children}
    </ScrollView>
  );
}

/**
 * One group of rows, with a title above it and a note below it. Rows are parted by a
 * hairline. A disabled section is dimmed and takes no taps.
 */
export function Section(props: {
  readonly header?: string;
  /** A control at the trailing end of the header, such as "Edit". */
  readonly accessory?: ReactNode;
  readonly footer?: string;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const theme = useTheme();
  const rows = Children.toArray(props.children);
  return (
    <View
      style={[styles.section, props.disabled === true ? styles.disabled : null]}
      pointerEvents={props.disabled === true ? 'none' : 'auto'}
    >
      {props.header !== undefined || props.accessory !== undefined ? (
        <View style={styles.header}>
          <Text style={[styles.headerText, { color: theme.secondaryLabel }]}>
            {props.header?.toUpperCase()}
          </Text>
          {props.accessory}
        </View>
      ) : null}
      <View style={[styles.group, { backgroundColor: theme.cell }]}>
        {rows.map((row, index) => (
          <View
            key={index}
            style={
              index > 0
                ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.separator }
                : null
            }
          >
            {row}
          </View>
        ))}
      </View>
      {props.footer !== undefined ? (
        <Text style={[styles.footer, { color: theme.secondaryLabel }]}>{props.footer}</Text>
      ) : null}
    </View>
  );
}

/** One row of a section. With `onPress` it is a button. */
export function Row(props: {
  readonly onPress?: (() => void) | undefined;
  readonly style?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}): ReactElement {
  const theme = useTheme();
  if (!props.onPress) return <View style={[styles.row, props.style]}>{props.children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.row,
        props.style,
        pressed ? { backgroundColor: theme.fill } : null,
      ]}
    >
      {props.children}
    </Pressable>
  );
}

/** A label at the leading end and its value at the trailing end. */
export function LabeledRow(props: {
  readonly label: string;
  readonly value?: string;
  /** Shown in place of the value: a spinner, a logo beside the value. */
  readonly children?: ReactNode;
  readonly onPress?: (() => void) | undefined;
}): ReactElement {
  const theme = useTheme();
  return (
    <Row onPress={props.onPress}>
      <Text style={[styles.text, { color: theme.label }]}>{props.label}</Text>
      <View style={styles.value}>
        {props.children ?? (
          <Text selectable style={[styles.text, styles.valueText, { color: theme.secondaryLabel }]}>
            {props.value}
          </Text>
        )}
      </View>
    </Row>
  );
}

/** A line of secondary text that fills a row. */
export function Note(props: { readonly children: string }): ReactElement {
  const theme = useTheme();
  return (
    <Row>
      <Text style={[styles.text, { color: theme.secondaryLabel }]}>{props.children}</Text>
    </Row>
  );
}

/** A row that is one tinted word: "Done", "Try again", "Remove". */
export function ButtonRow(props: {
  readonly title: string;
  readonly destructive?: boolean;
  readonly onPress: () => void;
}): ReactElement {
  const theme = useTheme();
  return (
    <Row onPress={props.onPress}>
      <Text
        style={[
          styles.text,
          { color: props.destructive === true ? theme.destructive : theme.tint },
        ]}
      >
        {props.title}
      </Text>
    </Row>
  );
}

/** The demo's spinner, in the colour of secondary text. */
export function Spinner(): ReactElement {
  const theme = useTheme();
  return <ActivityIndicator size="small" color={theme.secondaryLabel} />;
}

export const formStyles = StyleSheet.create({
  text: {
    fontSize: 17,
  },
  footnote: {
    fontSize: 13,
  },
});

const styles = StyleSheet.create({
  form: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 32,
  },
  section: {
    marginTop: 20,
  },
  disabled: {
    opacity: 0.5,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 7,
    minHeight: 18,
  },
  headerText: {
    fontSize: 13,
  },
  group: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  footer: {
    fontSize: 13,
    marginHorizontal: 16,
    marginTop: 7,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  text: {
    fontSize: 17,
  },
  value: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  valueText: {
    flexShrink: 1,
    textAlign: 'right',
  },
});
