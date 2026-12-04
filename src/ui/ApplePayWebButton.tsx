import { useCallback, useEffect, useRef, type ReactElement } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { WebView } from 'react-native-webview';

import type { ReturnURLs } from '../core';
import { schemeOf } from '../core/url';
import { withoutFragment } from './applePayPage';

/**
 * What the button page tells the app. All of it is read off navigations: WebKit
 * switches Apple Pay off in a WKWebView as soon as the app injects script
 * (WKUserScript, evaluateJavaScript, callAsyncJavaScript), so there is no bridge.
 */
export type ApplePayButtonEvent =
  /** The page is drawn; the button can be tapped. */
  | { readonly kind: 'ready' }
  /** The payment sheet was dismissed without paying. */
  | { readonly kind: 'cancelled' }
  /** The sheet authorised; the page left for Hesabe to take the payment. */
  | { readonly kind: 'processing' }
  /** Hesabe came back to a return URL. Look the payment up, don't trust the URL. */
  | { readonly kind: 'returned' }
  /** The page failed after the sheet: Hesabe may or may not have charged. */
  | { readonly kind: 'lost'; readonly message: string }
  /** The page never drew. Nothing was charged. */
  | { readonly kind: 'failed'; readonly message: string };

/** The longest the button page may take to draw, as the iOS SDK allows it. */
const PAGE_TIMEOUT = 20_000;

/**
 * A web view that is nothing but the system Apple Pay button, drawn by WebKit on a
 * clear background. Give it a frame and clip it.
 */
export function ApplePayWebButton(props: {
  /** The hosted page with this payment's settings in its fragment. */
  readonly pageURL: string;
  readonly returnURLs: ReturnURLs;
  readonly cancelURL: string;
  readonly onEvent: (event: ApplePayButtonEvent) => void;
  readonly style?: StyleProp<ViewStyle>;
}): ReactElement {
  const { pageURL, returnURLs, cancelURL, onEvent } = props;
  const webView = useRef<WebView<object>>(null);
  const isButtonDrawn = useRef(false);
  const hasLeft = useRef(false);
  const isDone = useRef(false);

  const finish = useCallback(
    (event: ApplePayButtonEvent) => {
      if (isDone.current) return;
      isDone.current = true;
      onEvent(event);
    },
    [onEvent],
  );

  const endIfReturn = useCallback(
    (url: string | undefined): boolean => {
      if (url === undefined || !returnURLs.matches(url)) return false;
      webView.current?.stopLoading();
      finish({ kind: 'returned' });
      return true;
    },
    [finish, returnURLs],
  );

  const fail = useCallback(
    (message: string) => {
      finish(hasLeft.current ? { kind: 'lost', message } : { kind: 'failed', message });
    },
    [finish],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (isButtonDrawn.current) return;
      webView.current?.stopLoading();
      finish({ kind: 'failed', message: 'The request timed out.' });
    }, PAGE_TIMEOUT);
    return () => clearTimeout(timer);
  }, [finish]);

  return (
    // react-native-webview 14.0.1 declares `WebView<P = undefined>`, which leaves its
    // props as `never` under strict type checking. Naming `P` reads the same in every
    // version.
    <WebView<object>
      ref={webView}
      source={{ uri: pageURL }}
      style={[styles.button, props.style]}
      // Every address reaches the policy question below, which loads https only.
      originWhitelist={['*']}
      // A store of its own, in memory, gone with the web view: no cookies or cache are
      // carried between payments. The button is drawn on iOS only.
      incognito
      cacheEnabled={false}
      // react-native-webview adds a script of its own to every page unless this is set,
      // and WebKit switches Apple Pay off in a web view the app has injected script
      // into. No `onMessage`, no `injectedJavaScript` and no `injectJavaScript()` here.
      enableApplePay
      allowsLinkPreview={false}
      allowsBackForwardNavigationGestures={false}
      scrollEnabled={false}
      bounces={false}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      // A new window is refused: the button opens none.
      onOpenWindow={() => {}}
      onShouldStartLoadWithRequest={(request) => {
        const url = request.url;
        if (!request.isTopFrame) return true;

        if (returnURLs.matches(url)) {
          finish({ kind: 'returned' });
          return false;
        }
        if (url.startsWith(cancelURL)) {
          // The page stays where it is, so the same button can be tapped again.
          if (!isDone.current) onEvent({ kind: 'cancelled' });
          return false;
        }
        const isButtonPage = withoutFragment(url) === withoutFragment(pageURL);
        if (isButtonPage && !isButtonDrawn.current) return true;
        if (schemeOf(url) !== 'https' || !isButtonDrawn.current) return false;

        // Leaving the button page: Hesabe's script sends the authorised payment to
        // Hesabe as a top-level navigation, and Hesabe redirects to a return URL.
        if (!hasLeft.current) {
          hasLeft.current = true;
          onEvent({ kind: 'processing' });
        }
        return true;
      }}
      // The redirect to the return URL stays inside one navigation. The progress
      // events carry the address that navigation has reached.
      onLoadStart={(event) => {
        endIfReturn(event.nativeEvent.url);
      }}
      onLoadProgress={(event) => {
        endIfReturn(event.nativeEvent.url);
      }}
      onHttpError={(event) => {
        if (endIfReturn(event.nativeEvent.url)) return;
        if (!isButtonDrawn.current) {
          webView.current?.stopLoading();
          finish({
            kind: 'failed',
            message: `The button page answered ${event.nativeEvent.statusCode}.`,
          });
        }
      }}
      onLoad={(event) => {
        if (endIfReturn(event.nativeEvent.url)) return;
        if (isButtonDrawn.current || isDone.current) return;
        isButtonDrawn.current = true;
        onEvent({ kind: 'ready' });
      }}
      onError={(event) => {
        // The library's own error screen is not shown in a slot the size of a button.
        event.preventDefault();
        fail(event.nativeEvent.description);
      }}
      onContentProcessDidTerminate={() => {
        fail(hasLeft.current ? 'The page stopped mid-payment.' : 'The button page stopped.');
      }}
    />
  );
}

const styles = StyleSheet.create({
  button: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
