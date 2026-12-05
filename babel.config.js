module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Must be last. Reanimated's worklets are compiled here; without it every
    // gesture silently falls back to the JS thread.
    plugins: ['react-native-worklets/plugin'],
  };
};
