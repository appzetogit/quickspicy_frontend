package expo.modules.neworderoverlay

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat

/**
 * The fallback alert, for when the floating card cannot be shown.
 *
 * This lives in Kotlin rather than Dart because the alert needs exactly one
 * owner. It used to be posted by the Dart background handler, which the
 * firebase_messaging plugin starts from its OWN broadcast receiver
 * (`FlutterFirebaseMessagingReceiver` listens for `c2dm.intent.RECEIVE` and
 * enqueues the background isolate directly) — completely independently of the
 * messaging service. So no amount of returning early from the service could
 * stop it, and the notification kept landing on top of the card. Deciding here,
 * where the overlay's own outcome is known, is the only place the two cannot
 * both fire.
 */
object NewOrderNotifier {
    private const val TAG = "NewOrderNotifier"

    /**
     * The channel the backend addresses, and it is deliberately SILENT.
     *
     * One order used to make two noises. The backend sends a new order as two
     * messages: a notification leg the system tray renders by itself, and a
     * data leg that wakes this process and raises the order card. The tray leg
     * played this channel's sound while the card played its own — two different
     * rings, a beat apart, for one order.
     *
     * The card is the alert, so it owns the sound and this one has none. The
     * tray copy is only a visible backstop, and [NewOrderOverlay] cancels it the
     * moment the card is up.
     *
     * Must match `androidChannelId` in the backend's `order.helpers.js`: Android
     * silently demotes a notification naming a channel the device does not have,
     * so a mismatch looks exactly like the push never arriving. The id carries a
     * version because a channel's sound and importance are frozen at creation —
     * silencing the old `new_order_channel` in place is impossible, on any
     * device that already has it, so it had to become a new id on both sides.
     */
    // Must equal the androidChannelId the backend sends (order.helpers.js: "new_order_channel").
    const val CHANNEL_ID = "new_order_channel"

    /**
     * The channel [post] uses, and the only notification here that makes a
     * noise.
     *
     * Separate from [CHANNEL_ID] because it fires under the opposite condition:
     * this one is the fallback for when the card could NOT be shown, so nothing
     * else is going to alert the restaurant and it has to be loud. A single
     * channel cannot be both, since the sound is fixed at creation.
     */
    const val ALERT_CHANNEL_ID = "new_order_alert_v3"

    /**
     * Channel ids earlier builds and older backends addressed.
     *
     * Created silent alongside [CHANNEL_ID] so the ring is right whether or not
     * the backend has been redeployed yet: a push naming any of these still
     * arrives, still shows, and still makes no noise of its own, leaving the
     * order card as the single alert. Without this, a not-yet-deployed backend
     * sends an id the app no longer has, Android falls back to the manifest
     * default channel, and the tray copy plays the system tone on top of the
     * card's ring — the exact two-sounds bug, back again.
     *
     * A device that already created one of these with a sound keeps that sound
     * (channel settings are frozen), so only a reinstall fully clears it.
     */
    private val LEGACY_PUSH_CHANNEL_IDS = listOf("new_order_channel")

    fun notificationId(orderId: String): Int = orderId.hashCode() and 0x7fffffff

    fun post(context: Context, data: Map<String, String>) {
        val orderId = data.firstNonEmpty("orderMongoId", "orderId", "_id")
        if (orderId.isEmpty()) {
            Log.w(TAG, "[NEW_ORDER_NOTIFICATION] no order id — nothing to post")
            return
        }

        val display = data.firstNonEmpty("orderDisplayId", "orderNumber")
            .ifEmpty { "#" + orderId.takeLast(6).uppercase() }
        val itemsList = data.firstNonEmpty("itemsList")
        val total = data.firstNonEmpty("total")
        val customer = data.firstNonEmpty("customerName")
        val address = data.firstNonEmpty("address")
        // The customer's note to the kitchen (push field `note`).
        val note = data.firstNonEmpty("note")

        val body = buildString {
            append("Order ").append(display)
            if (total.isNotEmpty()) append("  •  ₹").append(formatRupees(total))
            if (itemsList.isNotEmpty()) append("\n").append(itemsList)
            if (note.isNotEmpty()) append("\n📝 Note: ").append(note)
            if (customer.isNotEmpty()) append("\n").append(customer)
            if (address.isNotEmpty()) append("\n").append(address)
        }

        ensureChannel(context)

        val notification = NotificationCompat.Builder(context, ALERT_CHANNEL_ID)
            .setSmallIcon(context.applicationInfo.icon)
            .setContentTitle("🔔 New Order Received!")
            .setContentText(body.lineSequence().first())
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setColor(0xFFE64100.toInt())
            .setAutoCancel(true)
            .setFullScreenIntent(openIntent(context, orderId, autoAccept = false), true)
            .setContentIntent(openIntent(context, orderId, autoAccept = false))
            .addAction(0, "Accept", openIntent(context, orderId, autoAccept = true))
            .addAction(0, "Reject", rejectIntent(context, orderId))
            .build()

        try {
            val manager =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.notify(notificationId(orderId), notification)
            Log.d(TAG, "[NEW_ORDER_NOTIFICATION] posted fallback for $orderId")
        } catch (e: SecurityException) {
            // POST_NOTIFICATIONS refused on Android 13+. Nothing to recover.
            Log.w(TAG, "[NEW_ORDER_NOTIFICATION] not permitted: $e")
        }
    }

    fun cancel(context: Context, orderId: String) {
        try {
            val manager =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.cancel(notificationId(orderId))
            // The copy FCM renders from the server's own notification block,
            // tagged `order_<id>` under id 0 — the tag is a contract with
            // order.helpers.js.
            manager.cancel("order_$orderId", 0)
        } catch (e: Exception) {
            Log.w(TAG, "could not cancel notifications for $orderId: $e")
        }
    }

    /**
     * Creates both channels, if they do not exist yet.
     *
     * Public because MainActivity calls it too: they must exist before the
     * first push lands, and this class only runs once one already has. If FCM
     * auto-creates the push channel first it is stuck at default importance
     * with the default tone until a reinstall.
     */
    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager =
            context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        for (id in listOf(CHANNEL_ID) + LEGACY_PUSH_CHANNEL_IDS) {
            if (manager.getNotificationChannel(id) != null) continue
            manager.createNotificationChannel(
                NotificationChannel(
                    id,
                    "New orders",
                    // Still HIGH: it should appear as a heads-up so the order is
                    // visible at a glance. Silent, not quiet — the card is what
                    // makes the noise.
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = "Incoming orders. The order card plays the alert."
                    setSound(null, null)
                    enableVibration(false)
                },
            )
            Log.d(TAG, "[NOTIFICATION_CHANNEL] id = $id importance = HIGH silent")
        }

        if (manager.getNotificationChannel(ALERT_CHANNEL_ID) == null) {
            manager.createNotificationChannel(
                NotificationChannel(
                    ALERT_CHANNEL_ID,
                    "New order alert",
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = "Sounds when the order card cannot be shown"
                    enableVibration(true)
                    setSound(
                        Uri.parse("android.resource://${context.packageName}/${R.raw.qs_new_order_ring}"),
                        AudioAttributes.Builder()
                            // Alarm usage, so it is audible with media volume
                            // down — and the same ring the card loops, so a
                            // restaurant only ever learns one sound.
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build(),
                    )
                },
            )
            Log.d(TAG, "[NOTIFICATION_CHANNEL] id = $ALERT_CHANNEL_ID importance = HIGH sound = qs_new_order_ring")
        }
    }

    private fun openIntent(context: Context, orderId: String, autoAccept: Boolean): PendingIntent {
        // Explicit component for the same reason as NewOrderOverlay.openApp: a
        // launcher intent against an existing task is delivered as a plain
        // resume, and the extras are dropped.
        val intent = launchIntent(context).apply {
            addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
            )
            putExtra(NewOrderOverlay.EXTRA_ORDER_ID, orderId)
            putExtra(NewOrderOverlay.EXTRA_AUTO_ACCEPT, autoAccept)
        }
        return PendingIntent.getActivity(
            context,
            notificationId(orderId) + if (autoAccept) 1 else 0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun rejectIntent(context: Context, orderId: String): PendingIntent {
        val intent = Intent(context, RejectOrderReceiver::class.java)
            .putExtra(NewOrderOverlay.EXTRA_ORDER_ID, orderId)
        return PendingIntent.getBroadcast(
            context,
            notificationId(orderId) + 2,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}

/**
 * Rejecting from the notification, without opening the app.
 *
 * The id is queued rather than sent: this process cannot read the encrypted
 * auth token, so the app reports it on next launch. The backend's own
 * acceptance timeout expires the order regardless — this only makes it sooner.
 */
class RejectOrderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val orderId = intent.getStringExtra(NewOrderOverlay.EXTRA_ORDER_ID) ?: return
        context.getSharedPreferences(NewOrderOverlay.REJECT_PREFS, Context.MODE_PRIVATE)
            .let { prefs ->
                val queued = prefs.getStringSet(NewOrderOverlay.REJECT_KEY, emptySet())!!
                    .toMutableSet()
                queued.add(orderId)
                prefs.edit().putStringSet(NewOrderOverlay.REJECT_KEY, queued).apply()
            }
        NewOrderNotifier.cancel(context, orderId)
        NewOrderOverlay.dismissFor(orderId)
    }
}
