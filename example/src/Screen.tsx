import type { ReactElement, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from './theme';

/**
 * One screen of the demo: a bar with the title, a way back when there is one, and
 * the content under it.
 */
export function Screen(props: {
  readonly title: string;
  /** Goes back one screen. Left out on the home screen. */
  readonly onBack?: (() => void) | undefined;
  /** A control at the trailing end of the bar, such as "Clear". */
  readonly accessory?: ReactNode;
  /**
   * True while another screen covers this one. It keeps its state and its scroll
   * position, and takes no taps and no screen reader focus.
   */
  readonly hidden?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const theme = useTheme();
  return (
    <SafeAreaView
      style={[
        styles.screen,
        props.hidden === true ? styles.hidden : null,
        { backgroundColor: theme.background },
      ]}
    >
      <View style={styles.bar}>
        <View style={styles.titleRoom} pointerEvents="none">
          <Text accessibilityRole="header" style={[styles.title, { color: theme.label }]}>
            {props.title}
          </Text>
        </View>
        {props.onBack ? (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={props.onBack}>
            <Text style={[styles.action, { color: theme.tint }]}>Back</Text>
          </Pressable>
        ) : (
          <View />
        )}
        {props.accessory}
      </View>
      {props.children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  hidden: {
    display: 'none',
  },
  bar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  titleRoom: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 80,
    right: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
  },
  action: {
    fontSize: 17,
  },
});
