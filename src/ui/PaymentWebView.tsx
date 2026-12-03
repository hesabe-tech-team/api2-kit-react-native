import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { HesabeError, type ReturnURLs } from '../core';
import { decideNavigation, isExternal } from './navigation';
import { openExternally } from './openExternally';
import { usePalette } from './palette';
import { StatusView, type Status } from './StatusView';

/** How the payment page ended. It never says how the payment ended. */
export type PageOutcome =
  /** Hesabe navigated to a return URL. */
  | { readonly kind: 'returned' }
  /** The customer tapped Cancel. */
  | { readonly kind: 'canceled' }
  /**
   * The page could not be loaded, or the connection dropped. `afterFirstPage` says
   * whether the customer had a page in front of them by then: before that nothing can
   * have been paid, after it a payment may have been sent.
   */
  | { readonly kind: 'failed'; readonly error: HesabeError; readonly afterFirstPage: boolean };

/**
 * How long the first page may take to finish loading on iOS before the flow ends as a
 * page that never showed. Hesabe's hosted page has taken more than six seconds on a
 * slow simulator, so the time is generous.
 */
const FIRST_PAGE_TIMEOUT = 60_000;

/**
 * Shows Hesabe's payment page and reports when the payment flow has ended. It never
 * says how it ended: `HesabeCheckoutSheet` asks Hesabe for that.
 */
export function PaymentWebView(props: {
  readonly pageURL: string;
  readonly returnURLs: ReturnURLs;
  /** The line under the loader until the first page has rendered: "Connecting to KNET…". */
  readonly loadingMessage: string;
  /**
   * Set by the sheet once the flow has ended: the page is hidden behind this status
   * while Hesabe is asked what happened, and while the outcome is shown.
   */
  readonly ended: Status | undefined;
  /** Called once, when the page itself ends the flow. */
  readonly onOutcome: (outcome: PageOutcome) => void;
  /** True while a later page of the flow loads: the bank's page after KNET's. */
  readonly onBusyChange: (busy: boolean) => void;
}): ReactElement {
  const { returnURLs, onOutcome, onBusyChange } = props;
  const palette = usePalette();
  const webView = useRef<WebView<object>>(null);

  // True once the flow has ended, by a return, a failure or the sheet's Cancel. Every
  // event that arrives later is ignored, so no two of them can disagree.
  const over = useRef(false);

  // False until the first page has rendered. An HTTP error before that is Hesabe
  // refusing the session, not a step of the payment.
  const [hasShownPage, setHasShownPage] = useState(false);
  const shown = useRef(false);

  const finish = useCallback(
    (outcome: PageOutcome) => {
      if (over.current) return;
      over.current = true;
      onBusyChange(false);
      onOutcome(outcome);
    },
    [onBusyChange, onOutcome],
  );

  const fail = useCallback(
    (error: HesabeError) => {
      finish({ kind: 'failed', error, afterFirstPage: shown.current });
    },
    [finish],
  );

  // On iOS the library reports a load that fails before the page is committed, and
  // has no event for one that fails after. A first page that stops there would leave
  // the loader up until Cancel, so its time is limited. The loader itself is lifted
  // only by a page that finished loading, never by this timer.
  const failNow = useRef(fail);
  useEffect(() => {
    failNow.current = fail;
  }, [fail]);
  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
    const timer = setTimeout(() => {
      if (shown.current) return;
      failNow.current(HesabeError.connection('the payment page did not finish loading'));
      webView.current?.stopLoading();
    }, FIRST_PAGE_TIMEOUT);
    return () => clearTimeout(timer);
  }, []);

  // The page on screen. It changes once at most: to the web page an Android `intent:`
  // address falls back to when the banking app is not installed.
  const [address, setAddress] = useState(props.pageURL);
  const loadInPage = useCallback((url: string) => {
    if (!over.current) setAddress(url);
  }, []);

  /** Every event funnels through here, so they cannot disagree. */
  const endIfReturn = useCallback(
    (url: string | undefined): boolean => {
      if (url === undefined || !returnURLs.matches(url)) return false;
      finish({ kind: 'returned' });
      // The return URL is never rendered: an event that is not the policy question
      // cannot refuse the navigation, so the load is stopped.
      webView.current?.stopLoading();
      return true;
    },
    [finish, returnURLs],
  );

  const hasEnded = props.ended !== undefined;
  useEffect(() => {
    if (!hasEnded) return;
    over.current = true;
    webView.current?.stopLoading();
  }, [hasEnded]);

  const status: Status | undefined =
    props.ended ?? (hasShownPage ? undefined : { kind: 'loading', message: props.loadingMessage });

  return (
    <View style={[styles.page, { backgroundColor: palette.background }]}>
      {/* react-native-webview 14.0.1 declares `WebView<P = undefined>`, which leaves its
          props as `never` under strict type checking. Naming `P` reads the same in
          every version. */}
      <WebView<object>
        ref={webView}
        source={{ uri: address }}
        // Hesabe's card form has a transparent page around the fields, so the app's
        // background shows through in light and dark mode.
        style={styles.webView}
        // Every address reaches the policy question below. The default list would send
        // a banking app's link through `Linking.canOpenURL`, which answers `false` for
        // schemes the app has not declared.
        originWhitelist={['*']}
        // Each payment starts without the cookies of the one before it. On iOS the web
        // view gets a store of its own, in memory, that is gone with it. On Android the
        // library has no such store: when this view is created it removes every cookie
        // and clears the cache, both shared by all the app's web views. Nothing is
        // cleared when the payment ends, so the gateway's cookies stay on disk until the
        // next payment opens, and what a page wrote to DOM storage is never cleared.
        incognito
        // On iOS react-native-webview adds a script of its own to every page, and WebKit
        // switches Apple Pay off in a web view the app has injected script into. This
        // prop is the one that makes it add none. No `onMessage`, no `injectedJavaScript`
        // and no `injectJavaScript()` anywhere in this file, for the same reason.
        enableApplePay
        // An iPad web view asks for desktop pages by default, and Hesabe's card form
        // answers those with HTTP 403: it is served to phone web views only.
        contentMode="mobile"
        allowsInlineMediaPlayback
        allowsBackForwardNavigationGestures={false}
        // Some 3-D Secure pages open with `target="_blank"`. With no `onOpenWindow` iOS
        // loads the page in place, and with this Android does too.
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(request) => {
          // Android does not say which frame asks: `isTopFrame` is then missing.
          const isMainFrame = request.isTopFrame !== false;
          switch (decideNavigation(request.url, isMainFrame, returnURLs)) {
            case 'allow':
              return true;
            case 'open':
              openExternally(request.url, loadInPage);
              return false;
            case 'returned':
              finish({ kind: 'returned' });
              return false;
          }
        }}
        onLoadStart={(event) => {
          if (endIfReturn(event.nativeEvent.url)) return;
          if (shown.current && !over.current) onBusyChange(true);
        }}
        // A server redirect stays inside one navigation. Hesabe returns to `responseUrl`
        // with exactly such a redirect, and the progress events carry the address the
        // navigation has reached.
        onLoadProgress={(event) => {
          if (endIfReturn(event.nativeEvent.url)) return;
          if (shown.current && !over.current) onBusyChange(event.nativeEvent.progress < 1);
        }}
        onHttpError={(event) => {
          const { url, statusCode } = event.nativeEvent;
          if (endIfReturn(url)) return;
          if (!shown.current && statusCode >= 400) {
            fail(HesabeError.rejected(`the payment page answered HTTP ${statusCode}`));
            webView.current?.stopLoading();
          }
        }}
        onLoad={(event) => {
          // A page that reached a return URL without any other event, by script.
          if (endIfReturn(event.nativeEvent.url)) return;
          // Android reports a failed load as a finished one followed by the error. The
          // cover is lifted a frame later, so the error is seen first and Android's own
          // error page never shows.
          requestAnimationFrame(() => {
            if (over.current) return;
            shown.current = true;
            setHasShownPage(true);
          });
        }}
        onLoadEnd={() => {
          if (!over.current) onBusyChange(false);
        }}
        onError={(event) => {
          // The library's own error screen is not shown: the status view covers the page.
          event.preventDefault();
          const { url } = event.nativeEvent;
          // A return URL with the app's own scheme, which no web view can load.
          if (endIfReturn(url)) return;
          // A banking app's link the SDK handed to the system. Android asks the app
          // about each navigation for 250 ms and then loads it, which fails for an
          // address only an app can open and leaves Android's error page on screen.
          // Going back puts the bank's page there again.
          if (isExternal(url)) {
            webView.current?.goBack();
            return;
          }
          fail(HesabeError.connection(event.nativeEvent.description));
        }}
        onContentProcessDidTerminate={() => {
          fail(HesabeError.connection('the payment page stopped'));
        }}
        onRenderProcessGone={() => {
          fail(HesabeError.connection('the payment page stopped'));
        }}
      />
      {status ? <StatusView status={status} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
