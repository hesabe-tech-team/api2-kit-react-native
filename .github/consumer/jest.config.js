// The Jest configuration the app template came with, and what the integration guide
// tells an app to add to it.
module.exports = {
  ...require('./jest.template.js'),
  // The SDK is TypeScript source, so Jest compiles it as it compiles React Native.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@hesabe-pay)/)',
  ],
  setupFiles: ['./jest.setup.js'],
};
