package expo.modules.neworderoverlay

/**
 * Whether the restaurant is currently looking at the app.
 *
 * Set from MainActivity's resume/pause. The FCM service reads it to decide who
 * owns a new order: the in-app dialog when the app is in front, the floating
 * overlay when it is not. Without it both would fire and the same order would
 * be offered twice.
 */
object AppForeground {
    @Volatile
    var isForeground: Boolean = false
}

/**
 * The app's own launcher activity (MainActivity), resolved at runtime: this
 * module ships as a library and cannot name the host app's classes.
 */
internal fun launchIntent(context: android.content.Context): android.content.Intent =
    (context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?: android.content.Intent(android.content.Intent.ACTION_MAIN).setPackage(context.packageName))
        .apply { component = component ?: resolveActivity(context.packageManager) }
