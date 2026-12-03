import { Linking } from 'react-native';

import { externalSteps } from './navigation';

/**
 * Follows a page's link to a banking app. Nothing is reported back: the outcome of the
 * payment comes from asking Hesabe.
 *
 * `Linking.canOpenURL` is not asked first. It answers `false` for every scheme the
 * app has not declared, and the SDK cannot know the schemes of Kuwait's banking apps.
 *
 * @param loadInPage loads an address in the payment web view: the web page an Android
 *   `intent:` address falls back to when the app is not installed.
 */
export function openExternally(url: string, loadInPage: (url: string) => void): void {
  const steps = externalSteps(url);
  void (async () => {
    for (const step of steps) {
      if (step.kind === 'page') {
        loadInPage(step.url);
        return;
      }
      try {
        await Linking.openURL(step.url);
        return;
      } catch {
        // No app takes this address. The next step is tried.
      }
    }
  })();
}
