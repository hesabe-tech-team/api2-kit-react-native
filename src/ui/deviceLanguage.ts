import { I18nManager, Platform, Settings } from 'react-native';

/**
 * The device's first language, as a tag such as `ar-KW` or `en-US`.
 *
 * On iOS it is the first entry of the customer's language list, not the language the
 * app is shown in, which is what the iOS SDK reads too. On Android it is the locale
 * of the app's resources.
 */
export function deviceLanguage(): string {
  if (Platform.OS === 'ios') {
    try {
      const languages: unknown = Settings.get('AppleLanguages');
      const first: unknown = Array.isArray(languages) ? languages[0] : undefined;
      if (typeof first === 'string' && first !== '') return first;
    } catch {
      // Falls through to the locale React Native itself reports.
    }
  }
  const identifier = I18nManager.getConstants().localeIdentifier;
  if (typeof identifier === 'string' && identifier !== '') return identifier.replace(/_/g, '-');
  return 'en';
}
