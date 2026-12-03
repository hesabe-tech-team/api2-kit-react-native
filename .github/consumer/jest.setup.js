// The packages the SDK stands on are native modules. Jest runs in Node, where there is
// no native side, so each one gets a stand-in.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
