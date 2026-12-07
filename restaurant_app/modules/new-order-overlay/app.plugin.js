/**
 * Host-activity settings the native new-order alert needs (they lived in the
 * Flutter app's AndroidManifest):
 *  - showWhenLocked / turnScreenOn: Accept on the card, or a full-screen
 *    fallback alert, opens the app over the lock screen.
 *  - FLUTTER_NOTIFICATION_CLICK: the backend stamps every push with that
 *    click_action; without a matching filter, tapping a notification does
 *    nothing at all.
 */
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

module.exports = function withNewOrderOverlay(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    activity.$['android:showWhenLocked'] = 'true';
    activity.$['android:turnScreenOn'] = 'true';
    activity['intent-filter'] = activity['intent-filter'] || [];
    const has = activity['intent-filter'].some((f) =>
      (f.action || []).some((a) => a.$['android:name'] === 'FLUTTER_NOTIFICATION_CLICK'),
    );
    if (!has) {
      activity['intent-filter'].push({
        action: [{ $: { 'android:name': 'FLUTTER_NOTIFICATION_CLICK' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
      });
    }
    return cfg;
  });
};
