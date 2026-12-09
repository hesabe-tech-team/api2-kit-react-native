import { webViewCalls } from './stubs/WebView';

// React only flushes effects inside `act` when it is told the environment has one.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The safe-area library's own stand-in: its provider needs no native measurements.
jest.mock(
  'react-native-safe-area-context',
  () =>
    jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default,
);

beforeEach(() => {
  webViewCalls.length = 0;
});
