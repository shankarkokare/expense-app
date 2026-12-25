// Screen sharing in calls (Android): react-native-webrtc needs its screen-capture service switched on,
// plus the foreground-service permissions Android 10+ asks for.
const { withMainApplication, withAndroidManifest } = require('expo/config-plugins');

module.exports = function withScreenShare(config) {
  config = withMainApplication(config, (c) => {
    let src = c.modResults.contents;
    if (!src.includes('WebRTCModuleOptions')) {
      const kotlin = c.modResults.language === 'kt';
      src = src.replace(/^(package [^\n]+\n)/m, `$1\nimport com.oney.WebRTCModule.WebRTCModuleOptions${kotlin ? '' : ';'}\n`);
      src = src.replace(/super\.onCreate\(\)(;?)/, `super.onCreate()$1\n    WebRTCModuleOptions.getInstance().enableMediaProjectionService = true${kotlin ? '' : ';'}`);
    }
    c.modResults.contents = src;
    return c;
  });
  config = withAndroidManifest(config, (c) => {
    const m = c.modResults.manifest;
    m['uses-permission'] = m['uses-permission'] || [];
    ['android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION'].forEach((p) => {
      if (!m['uses-permission'].some((x) => x.$['android:name'] === p)) m['uses-permission'].push({ $: { 'android:name': p } });
    });
    const app = m.application[0];
    app.service = app.service || [];
    const name = 'com.oney.WebRTCModule.MediaProjectionService';
    if (!app.service.some((s) => s.$['android:name'] === name)) app.service.push({ $: { 'android:name': name, 'android:foregroundServiceType': 'mediaProjection', 'android:exported': 'false' } });
    return c;
  });
  return config;
};
