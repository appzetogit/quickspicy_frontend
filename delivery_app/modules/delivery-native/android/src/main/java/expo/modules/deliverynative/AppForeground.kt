package expo.modules.deliverynative

/**
 * Whether the partner is currently looking at the app.
 *
 * Set from MainActivity's resume/pause. The FCM service reads it to decide who
 * owns a new order: the in-app alert when the app is in front, the floating
 * overlay when it is not. Without it both would fire and the partner would see
 * the same offer twice.
 */
object AppForeground {
    @Volatile
    var isForeground: Boolean = false
}

/** The app's launcher activity (MainActivity); this library cannot name the host app's classes. */
internal fun launchIntent(context: android.content.Context): android.content.Intent =
    (context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?: android.content.Intent(android.content.Intent.ACTION_MAIN).setPackage(context.packageName))

/**
 * Whether a rider is signed in, persisted so the FCM receiver can check it with
 * the app closed. Written by JS on login/logout; missing = signed in, so an
 * install upgraded from a build without this flag keeps getting offers.
 */
object AppSession {
    private const val PREFS = "qs_delivery_session"
    private const val KEY_SIGNED_OUT = "signed_out"

    fun setSignedOut(context: android.content.Context, signedOut: Boolean) {
        context.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE)
            .edit().putBoolean(KEY_SIGNED_OUT, signedOut).apply()
    }

    fun isSignedOut(context: android.content.Context): Boolean =
        context.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE)
            .getBoolean(KEY_SIGNED_OUT, false)
}
