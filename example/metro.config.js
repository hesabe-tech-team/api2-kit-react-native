// The demo runs the SDK from this repository's `src` folder, one level up, so a change
// to the SDK shows in the demo at once. An app of your own needs none of this: it
// installs the package, and Metro finds it in `node_modules`.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const source = path.resolve(__dirname, '..', 'src');
const sdk = '@hesabe-pay/react-native';

const config = getDefaultConfig(__dirname);

// Only the SDK's source is added, not the repository: the `node_modules` beside it, which
// the SDK's tests use, stays out of the bundle.
config.watchFolders = [source];

// One copy of React and of every native module: the demo's. This is where the SDK's
// own imports are found.
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === sdk) {
    return { type: 'sourceFile', filePath: path.join(source, 'index.ts') };
  }
  if (moduleName === `${sdk}/core`) {
    return { type: 'sourceFile', filePath: path.join(source, 'core', 'index.ts') };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
