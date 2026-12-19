package expo.modules.neworderoverlay

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.util.Log

/**
 * Raises the order card from the raw FCM broadcast.
 *
 * RestaurantMessagingService could not do this on its own. A new order is sent
 * as two messages (see notifyOwnersActionableAlert on the backend), and neither
 * one reaches that service here:
 *
 *  - The notification leg is rendered by Android itself. By design FCM does not
 *    call onMessageReceived for a message carrying a notification block while
 *    the app is in the background, so the service is skipped — the restaurant
 *    got the tray notification and no card.
 *  - The data-only leg would call it, but on this handset it was never
 *    delivered at all: FCM accepted every send and the device logged nothing,
 *    with the app foregrounded as well as backgrounded.
 *
 * The c2dm broadcast is delivered for BOTH legs regardless, which is how the
 * plugin's own receiver keeps working when the service does not. Declared above
 * that receiver's priority so the card is up before Dart is woken; the
 * broadcast is deliberately NOT aborted, so every existing Dart handler still
 * runs exactly as before.
 *
 * Showing the same order twice is already handled: NewOrderOverlay rebinds in
 * place when showingOrderId matches, so the second leg refreshes the card
 * rather than stacking a window or restarting the ringtone.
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

        // Any status past "created" means the order is answered: cancelled by
        // support, or accepted/rejected — possibly on another phone logged in
        // to the same restaurant. Every such update takes the card and
        // ringtone down.
        val status = data["orderStatus"] ?: data["status"] ?: ""
        val type = if (data["type"] == "order_status_update" && status.isNotEmpty() && status != "created" && status != "pending_payment") {
            "order_taken"
        } else {
            data["type"]
        }

        when (type) {
            "new_order" -> {
                // Foreground is excluded deliberately: the in-app dialog owns
                // that case, and floating a second copy over our own screen
                // helps nobody.
                if (AppForeground.isForeground) return
                Log.d(TAG, "[NEW_ORDER] type = new_order (broadcast)")
                if (NewOrderOverlay.show(context.applicationContext, data)) {
                    Log.d(TAG, "[NEW_ORDER] overlay owns this one — no notification")
                    clearTrayCopy(context.applicationContext, data)
                } else {
                    Log.d(TAG, "[NEW_ORDER] overlay unavailable — posting the fallback")
                    NewOrderNotifier.post(context.applicationContext, data)
                }
            }

            // Cancelled by the customer, or otherwise withdrawn. Takes the card
            // down wherever it is — this is the only path that can reach a
            // restaurant whose app is closed, so it is what stops the ringtone.
            "order_taken", "order_cancelled", "cancel_order" -> {
                val orderId = orderIdOf(data) ?: return
                Log.d(TAG, "[NEW_ORDER] withdrawn: $orderId (${data["type"]})")
                NewOrderOverlay.dismissFor(orderId)
                NewOrderNotifier.cancel(context.applicationContext, orderId)
                // An admin cancelling an order rings until the owner confirms.
                // In the foreground the app's own dialog does it.
                if (status == "cancelled_by_admin" && !AppForeground.isForeground) {
                    AdminCancelAlert.raise(context.applicationContext, data)
                }
            }
        }
    }

    /**
     * The notification leg is posted by Android as part of this same delivery,
     * so it does not exist yet while this receiver runs — cancelling now would
     * be a no-op and the plain copy would sit behind the card. Delayed just
     * past that, which is the only reason for the handler.
     */
    private fun clearTrayCopy(context: Context, data: Map<String, String>) {
        val orderId = orderIdOf(data) ?: return
        Handler(Looper.getMainLooper()).postDelayed(
            // A newer order may have sent this one back to the tray meanwhile.
            { if (!NewOrderOverlay.wasDisplaced(orderId)) NewOrderNotifier.cancel(context, orderId) },
            TRAY_CANCEL_DELAY_MS,
        )
    }

    private fun orderIdOf(data: Map<String, String>): String? =
        listOf("orderMongoId", "orderId", "_id")
            .firstNotNullOfOrNull { data[it]?.takeIf(String::isNotBlank) }

    private companion object {
        const val TAG = "RestaurantMessaging"
        const val TRAY_CANCEL_DELAY_MS = 1500L
    }
}
