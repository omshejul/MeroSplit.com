const path = require('node:path');
const config = require('../metro.config.cjs');
const nativeNavigation = path.join(__dirname, 'native-navigation.tsx');
const appStack = path.resolve(__dirname, '../src/AppStack');
const qaConfig = { ...config, transformer: { ...config.transformer, babelTransformerPath: require.resolve("./metro-native-transformer.cjs") } };

const original = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === 'web' && name === './App' && context.originModulePath === path.resolve(__dirname, '../index.ts')) {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'web-entry.tsx') };
  }
  if (platform !== 'web' && name === 'expo-secure-store') return { type: 'sourceFile', filePath: path.join(__dirname, 'secure-store.fixture.cjs') };
  if (platform !== 'web' && name.startsWith('.') && context.originModulePath !== nativeNavigation) {
    const requested = path.resolve(path.dirname(context.originModulePath), name).replace(/\.[jt]sx?$/, '');
    if (requested === appStack) return { type: 'sourceFile', filePath: nativeNavigation };
  }
  return original(context, name, platform);
};

module.exports = qaConfig;
