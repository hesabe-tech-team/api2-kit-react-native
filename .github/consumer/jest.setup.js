// The packages the SDK stands on are native modules. Jest runs in Node, where there is
// no native side, so each one gets a stand-in.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
// Without its own stand-in, `SafeAreaProvider` draws nothing under Jest.
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
