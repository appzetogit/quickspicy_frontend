package expo.modules.neworderoverlay

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The JS face of the native new-order alert (port of the Flutter app's
 * MainActivity method channel `new_order_overlay`). Method names match
 * src/core/services/new_order_overlay_bridge.ts.
 */
class NewOrderOverlayModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context unavailable" }

  /** The intent the activity was opened with — the overlay's tap or Accept/Reject carries the order here. */
  private var launchIntent: Intent? = null

  override fun definition() = ModuleDefinition {
    Name("NewOrderOverlay")

    OnCreate {
      // A channel's importance and sound are frozen at creation: they must
      // exist before the first push lands, or FCM creates them at default.
      NewOrderNotifier.ensureChannel(context)
      launchIntent = appContext.currentActivity?.intent
    }

    // The app is in front: the in-app dialog owns the order, so the floating
    // card and its ringtone must go (MainActivity.onResume in Flutter).
    OnActivityEntersForeground {
      AppForeground.isForeground = true
      NewOrderOverlay.dismiss()
    }
    OnActivityEntersBackground { AppForeground.isForeground = false }

    // singleTop/singleTask: a tap while the app runs arrives as a new intent.
    OnNewIntent { intent -> launchIntent = intent }

    Function("consumeLaunchOrder") {
      val intent = launchIntent ?: appContext.currentActivity?.intent
      // The card's own record first; the intent may not have arrived yet.
      NewOrderOverlay.pendingHandoff?.let { h ->
        NewOrderOverlay.pendingHandoff = null
        listOf(NewOrderOverlay.EXTRA_ORDER_ID, NewOrderOverlay.EXTRA_AUTO_ACCEPT,
          NewOrderOverlay.EXTRA_PREP_MINUTES, NewOrderOverlay.EXTRA_AUTO_REJECT).forEach { intent?.removeExtra(it) }
        return@Function mapOf("orderId" to h.orderId, "autoAccept" to h.autoAccept,
          "prepMinutes" to h.prepMinutes, "autoReject" to h.autoReject)
      }
      val orderId = intent?.getStringExtra(NewOrderOverlay.EXTRA_ORDER_ID)
      if (intent == null || orderId.isNullOrBlank()) return@Function null
      val result = mapOf(
        "orderId" to orderId,
        "autoAccept" to intent.getBooleanExtra(NewOrderOverlay.EXTRA_AUTO_ACCEPT, false),
        "prepMinutes" to intent.getIntExtra(NewOrderOverlay.EXTRA_PREP_MINUTES, 0),
        "autoReject" to intent.getBooleanExtra(NewOrderOverlay.EXTRA_AUTO_REJECT, false),
      )
      // Consumed exactly once, so a resume cannot re-raise an answered order.
      intent.removeExtra(NewOrderOverlay.EXTRA_ORDER_ID)
      intent.removeExtra(NewOrderOverlay.EXTRA_AUTO_ACCEPT)
      intent.removeExtra(NewOrderOverlay.EXTRA_PREP_MINUTES)
      intent.removeExtra(NewOrderOverlay.EXTRA_AUTO_REJECT)
      result
    }

    // Rejections tapped on the card, queued for the app to report (the card's
    // process cannot read the auth token).
    Function("takePendingRejections") {
      val prefs = context.getSharedPreferences(NewOrderOverlay.REJECT_PREFS, Context.MODE_PRIVATE)
      val queued = prefs.getStringSet(NewOrderOverlay.REJECT_KEY, emptySet())?.toList() ?: emptyList()
      prefs.edit().remove(NewOrderOverlay.REJECT_KEY).apply()
      queued
    }

    Function("hasOverlayPermission") { NewOrderOverlay.canDrawOverlay(context) }
    Function("requestOverlayPermission") {
      openSettings(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}")))
    }
    Function("hasFullScreenIntentPermission") { canUseFullScreenIntent() }
    Function("requestFullScreenIntentPermission") {
      openSettings(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}")))
    }
    // The card for an order that reached the app over the socket while it was
    // in the background — the push may be late or missing, the socket is not.
    // The same order arriving again by FCM rebinds this card, never a second.
    Function("showOverlay") { data: Map<String, Any?> ->
      val fields = data.mapNotNull { (k, v) -> v?.let { k to it.toString() } }.toMap()
      if (AppForeground.isForeground) return@Function false
      if (NewOrderOverlay.show(context.applicationContext, fields)) true
      else {
        NewOrderNotifier.post(context.applicationContext, fields)
        false
      }
    }
    Function("dismissOverlay") {
      NewOrderOverlay.dismiss()
      true
    }
    Function("dismissCancelAlert") {
      AdminCancelAlert.dismiss(context.applicationContext)
      true
    }
  }

  /** Android 14 revokes full-screen intents by default; re-checked, never trusted. */
  private fun canUseFullScreenIntent(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true
    val manager = context.getSystemService(NotificationManager::class.java) ?: return false
    return manager.canUseFullScreenIntent()
  }

  /** Settings screens vary by ROM and some throw; never let that crash the app. */
  private fun openSettings(intent: Intent): Boolean = try {
    val activity = appContext.currentActivity
    if (activity != null) activity.startActivity(intent)
    else context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
  } catch (_: Exception) {
    false
  }
}
