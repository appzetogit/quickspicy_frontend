/**
 * What targetSdk 36 changes under a React Native 0.77 app, put back:
 *  - Android 16 stops calling onBackPressed, which is all RN 0.77 listens to:
 *    without the opt-out the back button skips every BackHandler.
 *  - Android 15+ draws behind the navigation bar and no longer resizes for the
 *    keyboard, so the activity pads its own content by both.
 *
 * And 16 KB memory pages, which Play requires: NDK 28 builds for them by
 * default, and expo-image's GIF and AVIF decoders need their newer builds.
 */
const { withAndroidManifest, withMainActivity, withProjectBuildGradle, AndroidConfig } = require('expo/config-plugins');

const MARK = 'applyBottomInsets()';

function patchMainActivity(src) {
  if (src.includes(MARK)) return src;
  const out = src
    .replace('super.onCreate(null)\n  }\n', `super.onCreate(null)
    ${MARK}
  }

  /** Android 15+ is always edge to edge: keep content above the navigation bar and keyboard. */
  private fun applyBottomInsets() {
    if (Build.VERSION.SDK_INT < 35) return
    val content = findViewById<android.view.View>(android.R.id.content)
    androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val types = androidx.core.view.WindowInsetsCompat.Type.navigationBars() or
        androidx.core.view.WindowInsetsCompat.Type.ime()
      view.setPadding(0, 0, 0, insets.getInsets(types).bottom)
      insets
    }
  }
`);
  if (out === src) throw new Error('android-target36: MainActivity.onCreate not found');
  return out;
}

const NDK = '28.2.13676358';
const FORCE = `allprojects {
    // 16 KB pages: the versions expo-image asks for are 4 KB only.
    configurations.all {
        resolutionStrategy {
            force 'com.github.penfeizhou.android.animation:gif:3.0.5'
            force 'org.aomedia.avif.android:avif:1.1.1.14d8e3c4'
        }
    }
`;

function patchProjectGradle(src) {
  let out = src.replace(/ndkVersion = "[^"]*"/, `ndkVersion = "${NDK}"`);
  if (!out.includes(NDK)) throw new Error('android-target36: ndkVersion not found');
  if (!out.includes('animation:gif:3.0.5')) out = out.replace('allprojects {\n', FORCE);
  if (!out.includes('animation:gif:3.0.5')) throw new Error('android-target36: allprojects not found');
  return out;
}

module.exports = function withAndroidTarget36(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$['android:enableOnBackInvokedCallback'] = 'false';
    // Pushes from servers not yet updated carry the old Flutter click_action;
    // without this filter tapping one did nothing (restaurant and rider have it).
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    activity['intent-filter'] = activity['intent-filter'] || [];
    if (!activity['intent-filter'].some((f) => (f.action || []).some((a) => a.$['android:name'] === 'FLUTTER_NOTIFICATION_CLICK'))) {
      activity['intent-filter'].push({
        action: [{ $: { 'android:name': 'FLUTTER_NOTIFICATION_CLICK' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
      });
    }
    return cfg;
  });
  config = withProjectBuildGradle(config, (cfg) => {
    cfg.modResults.contents = patchProjectGradle(cfg.modResults.contents);
    return cfg;
  });
  return withMainActivity(config, (cfg) => {
    cfg.modResults.contents = patchMainActivity(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.patchMainActivity = patchMainActivity;
module.exports.patchProjectGradle = patchProjectGradle;
