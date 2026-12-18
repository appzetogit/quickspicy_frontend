package expo.modules.deliverynative

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.util.Log

/**
 * Raises the order card from the raw FCM broadcast (port of the Flutter app's
 * AppzetoMessagingService logic onto the receiver the restaurant app proved).
 *
 * A messaging-service subclass only sees data-only pushes while backgrounded;
 * the c2dm broadcast arrives for both legs of a new-order push, even with the
 * app closed. Priority above Firebase's own receiver so the card is up first,
 * and never aborted, so the JS handlers still run (they post nothing for a new
 * order on Android: this layer owns the card and the fallback).
 */
class NewOrderFcmReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val data = intent.extras
            ?.let { extras ->
                extras.keySet()
                    .filterNot { it.startsWith("google.") || it.startsWith("gcm.") }
                    .mapNotNull { key -> (extras.get(key) as? String)?.let { key to it } }
                    .toMap()
            }
            ?: return
        Log.d(TAG, "[FCM] MESSAGE RECEIVED (native) type=${data["type"]}")

        when (data["type"]) {
            "new_order" -> {
                // Signed out (logout): a push still in flight must not raise a card.
                if (AppSession.isSignedOut(context.applicationContext)) {
                    Log.d(TAG, "[NEW_ORDER] dropped — no rider signed in")
                    return
                }
                // Foreground: the in-app alert owns the order.
                if (AppForeground.isForeground) return
                // Already accepted (in the rider's trips) or this very offer
                // already rang: a re-sent push must not ring again.
                if (NewOrderOverlay.isStale(context.applicationContext, data)) {
                    Log.d(TAG, "[NEW_ORDER] dropped — order accepted or offer already shown")
                    clearTrayCopy(context.applicationContext, data)
                    return
                }
                Log.d(TAG, "[NEW_ORDER] type = new_order")
                if (NewOrderOverlay.show(context.applicationContext, data)) {
                    Log.d(TAG, "[NEW_ORDER] overlay owns this one — no notification")
                    clearTrayCopy(context.applicationContext, data)
                } else {
                    Log.d(TAG, "[NEW_ORDER] overlay unavailable — posting the fallback")
                    NewOrderNotifier.post(context.applicationContext, data)
                }
            }
            // Claimed by another partner, or withdrawn: take the card down and
            // stop the ringtone, even with the app closed.
            "order_taken", "order_cancelled" -> {
                val orderId = orderIdOf(data) ?: return
                Log.d(TAG, "[NEW_ORDER] withdrawn: $orderId (${data["type"]})")
                NewOrderOverlay.dismissFor(orderId)
                NewOrderNotifier.cancel(context.applicationContext, orderId)
            }
        }
    }

    /** The notification leg is posted by Android after this runs; cancel it just after. */
    private fun clearTrayCopy(context: Context, data: Map<String, String>) {
        val orderId = orderIdOf(data) ?: return
        Handler(Looper.getMainLooper()).postDelayed({ NewOrderNotifier.cancel(context, orderId) }, 1500L)
    }

    private fun orderIdOf(data: Map<String, String>): String? =
        listOf("orderMongoId", "orderId", "_id").firstNotNullOfOrNull { data[it]?.takeIf(String::isNotBlank) }

    private companion object {
        const val TAG = "DeliveryMessaging"
    }
}
