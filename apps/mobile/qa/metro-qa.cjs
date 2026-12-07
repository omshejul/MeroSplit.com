const path = require('node:path');
const config = require('../metro.config.cjs');
const qaConfig = { ...config, transformer: { ...config.transformer, babelTransformerPath: require.resolve("./metro-native-transformer.cjs") } };

const original = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === 'web' && name === './App' && context.originModulePath === path.resolve(__dirname, '../index.ts')) {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'web-entry.tsx') };
  }
  if (platform !== 'web' && name === 'expo-secure-store') return { type: 'sourceFile', filePath: path.join(__dirname, 'secure-store.fixture.cjs') };
  if (platform !== 'web' && name === './src/AppStack' && context.originModulePath === path.resolve(__dirname, '../App.tsx')) {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'native-navigation.tsx') };
  }
  return original(context, name, platform);
};

module.exports = qaConfig;
