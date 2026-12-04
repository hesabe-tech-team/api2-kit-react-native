import type { ReactElement } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { usePalette } from './palette';

/**
 * The bar above every screen of the sheet: Cancel on the leading side, the title in
 * the middle, and a small spinner on the trailing side while a later page loads.
 */
export function SheetBar(props: {
  readonly title: string | undefined;
  readonly cancelTitle: string;
  /** `undefined` while the sheet is asking Hesabe: Cancel is then shown dimmed. */
  readonly onCancel: (() => void) | undefined;
  readonly busy: boolean;
}): ReactElement {
  const palette = usePalette();
  const enabled = props.onCancel !== undefined;

  return (
    <View style={[styles.bar, { borderBottomColor: palette.separator }]}>
      {props.title !== undefined ? (
        <View style={styles.titleRoom} pointerEvents="none">
          <Text
            numberOfLines={1}
            accessibilityRole="header"
            style={[styles.title, { color: palette.label }]}
          >
            {props.title}
          </Text>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !enabled }}
        disabled={!enabled}
        hitSlop={8}
        onPress={props.onCancel}
        style={({ pressed }) => ({ opacity: pressed ? 0.4 : 1 })}
      >
        <Text style={[styles.cancel, { color: enabled ? palette.tint : palette.secondaryLabel }]}>
          {props.cancelTitle}
        </Text>
      </Pressable>
      {props.busy ? <ActivityIndicator size="small" color={palette.secondaryLabel} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRoom: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 88,
    right: 88,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
  },
  cancel: {
    fontSize: 17,
  },
});
