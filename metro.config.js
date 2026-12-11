// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Bundle markdown files (e.g. assets/tcsandcs.md) as assets so they can be read at runtime.
config.resolver.assetExts.push('md');

module.exports = config;
