/**
 * What targetSdk 36 changes under a React Native 0.76 app, put back:
 *  - Android 16 stops calling onBackPressed, which is all RN 0.76 listens to:
 *    without the opt-out the back button skips every BackHandler.
 *  - Android 15+ draws behind the navigation bar and no longer resizes for the
 *    keyboard, so the activity pads its own content by both.
 */
const { withAndroidManifest, withMainActivity, AndroidConfig } = require('expo/config-plugins');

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

module.exports = function withAndroidTarget36(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$['android:enableOnBackInvokedCallback'] = 'false';
    return cfg;
  });
  return withMainActivity(config, (cfg) => {
    cfg.modResults.contents = patchMainActivity(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.patchMainActivity = patchMainActivity;
