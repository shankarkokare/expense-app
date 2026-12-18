// Adds the app icon & splash on top of app.json (app.json keeps your Expo project ID; don't edit it for this).
module.exports = ({ config }) => ({
  ...config,
  icon: './assets/icon.png',
  splash: { image: './assets/splash-icon.png', resizeMode: 'contain', backgroundColor: '#1B7F5A' },
  android: {
    ...(config.android || {}),
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#1B7F5A' },
  },
  web: { ...(config.web || {}), favicon: './assets/favicon.png' },
});
