import { Linking } from 'react-native';

import { externalCandidates } from './navigation';

/**
 * Hands a banking app's link to the system. Nothing is reported back: the payment
 * page stays where it is, and the outcome comes from asking Hesabe.
 *
 * `Linking.canOpenURL` is not asked first. It answers `false` for every scheme the
 * app has not declared, and the SDK cannot know the schemes of Kuwait's banking apps.
 */
export function openExternally(url: string): void {
  const candidates = externalCandidates(url);
  void (async () => {
    for (const candidate of candidates) {
      try {
        await Linking.openURL(candidate);
        return;
      } catch {
        // No app takes this address. The next one is tried.
      }
    }
  })();
}
