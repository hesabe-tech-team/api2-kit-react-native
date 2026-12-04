import { useImperativeHandle, type ReactElement, type Ref } from 'react';
import { View } from 'react-native';

/** What the SDK asked the web view to do, in order. Emptied before each test. */
export const webViewCalls: string[] = [];

/**
 * Stands in for the native web view under Jest. It draws nothing and keeps the props
 * it was given, so a test plays the part of the page: it calls `onLoad`,
 * `onShouldStartLoadWithRequest` and the others as WebKit and Chromium would.
 */
export function WebView({ ref }: { readonly ref?: Ref<unknown> }): ReactElement {
  useImperativeHandle(ref, () => ({
    stopLoading: () => webViewCalls.push('stopLoading'),
    goBack: () => webViewCalls.push('goBack'),
  }));
  return <View />;
}
