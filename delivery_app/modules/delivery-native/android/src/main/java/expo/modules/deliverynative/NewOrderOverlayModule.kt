package expo.modules.deliverynative

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Port of the Flutter MainActivity `new_order_overlay` channel; names match new_order_overlay_bridge.ts. */
class NewOrderOverlayModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context unavailable" }
  private var launchIntent: Intent? = null

  override fun definition() = ModuleDefinition {
    Name("NewOrderOverlay")

    OnCreate { launchIntent = appContext.currentActivity?.intent }
    OnActivityEntersForeground {
      AppForeground.isForeground = true
      NewOrderOverlay.dismiss()
    }
    OnActivityEntersBackground { AppForeground.isForeground = false }
    OnNewIntent { intent -> launchIntent = intent }

    Function("consumeLaunchOrder") {
      val intent = launchIntent ?: appContext.currentActivity?.intent
      // The card's own record first; the intent may not have arrived yet.
      NewOrderOverlay.pendingHandoff?.let { (orderId, autoAccept) ->
        NewOrderOverlay.pendingHandoff = null
        intent?.removeExtra(NewOrderOverlay.EXTRA_ORDER_ID)
        intent?.removeExtra(NewOrderOverlay.EXTRA_AUTO_ACCEPT)
        return@Function mapOf("orderId" to orderId, "autoAccept" to autoAccept)
      }
      val orderId = intent?.getStringExtra(NewOrderOverlay.EXTRA_ORDER_ID)
      if (intent == null || orderId.isNullOrBlank()) return@Function null
      val autoAccept = intent.getBooleanExtra(NewOrderOverlay.EXTRA_AUTO_ACCEPT, false)
      // Consumed once, so a resume cannot re-raise an answered order.
      intent.removeExtra(NewOrderOverlay.EXTRA_ORDER_ID)
      intent.removeExtra(NewOrderOverlay.EXTRA_AUTO_ACCEPT)
      mapOf("orderId" to orderId, "autoAccept" to autoAccept)
    }
    Function("takePendingRejections") {
      val prefs = context.getSharedPreferences(NewOrderOverlay.REJECT_PREFS, Context.MODE_PRIVATE)
      val queued = prefs.getStringSet(NewOrderOverlay.REJECT_KEY, emptySet())?.toList() ?: emptyList()
      prefs.edit().remove(NewOrderOverlay.REJECT_KEY).apply()
      queued
    }
    Function("hasOverlayPermission") { NewOrderOverlay.canDrawOverlay(context) }
    Function("requestOverlayPermission") {
      startSafely(appContext, Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}")))
    }
    // The card for an offer that reached the app over the socket while it was
    // in the background — the push may be late or missing, the socket is not.
    // The same order arriving again by FCM rebinds this card, never a second.
    Function("showOverlay") { data: Map<String, Any?> ->
      val fields = data.mapNotNull { (k, v) -> v?.let { k to it.toString() } }.toMap()
      if (AppForeground.isForeground) return@Function false
      // Accepted already, or this offer already rang: nothing to show or post.
      if (NewOrderOverlay.isStale(context.applicationContext, fields)) return@Function false
      if (NewOrderOverlay.show(context.applicationContext, fields)) true
      else {
        NewOrderNotifier.post(context.applicationContext, fields)
        false
      }
    }
    // Signed out: the FCM receiver raises nothing for a stray push.
    Function("setSignedOut") { signedOut: Boolean ->
      AppSession.setSignedOut(context, signedOut)
      true
    }
    Function("markOrderAccepted") { orderId: String ->
      NewOrderOverlay.markAccepted(context.applicationContext, orderId)
      true
    }
    Function("dismissOverlayFor") { orderId: String ->
      NewOrderOverlay.dismissFor(orderId)
      NewOrderNotifier.cancel(context.applicationContext, orderId)
      true
    }
    Function("dismissOverlay") {
      NewOrderOverlay.dismiss()
      true
    }
  }
}

/** Settings screens vary by ROM and some throw on launch; never let that crash the app. */
internal fun startSafely(appContext: expo.modules.kotlin.AppContext, intent: Intent): Boolean = try {
  val activity = appContext.currentActivity
  if (activity != null) activity.startActivity(intent)
  else appContext.reactContext?.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  true
} catch (_: Exception) {
  false
}
