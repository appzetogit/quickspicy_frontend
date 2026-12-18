package expo.modules.neworderoverlay

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * An order the admin cancelled while the app was not on screen: a card over
 * other apps with a looping alarm, until the owner taps OK.
 *
 * The notification's own looping sound (FLAG_INSISTENT) played once and
 * stopped on Samsung, so the ring is our own MediaPlayer, as on the new-order
 * card. The order is also queued in the Flutter side's SharedPreferences so
 * the app still asks for confirmation if the card could not be drawn; OK on
 * the card clears it from that queue.
 */
object AdminCancelAlert {
    private const val TAG = "AdminCancelAlert"
    const val NOTIFICATION_ID = 7301
    private const val PREFS = "FlutterSharedPreferences"
    private const val KEY = "flutter.pending_admin_cancels"

    /** ponytail: a backstop so a lost phone does not ring forever. */
    private const val MAX_RING_MS = 15 * 60 * 1000L

    private val main = Handler(Looper.getMainLooper())
    private var player: MediaPlayer? = null
    private var card: View? = null
    private var stopper: Runnable? = null

    fun raise(context: Context, data: Map<String, String>) {
        val orderId = data.firstNonEmpty("orderMongoId", "orderId", "_id")
        if (orderId.isEmpty()) return
        val display = data.firstNonEmpty("orderDisplayId", "orderNumber", "orderId")
        val reason = data.firstNonEmpty("cancellationReason", "reason")

        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val list = runCatching { JSONArray(prefs.getString(KEY, "[]")) }.getOrDefault(JSONArray())
        val known = (0 until list.length()).any { list.optJSONObject(it)?.optString("orderId") == orderId }
        if (!known) {
            list.put(JSONObject().put("orderId", orderId).put("display", display).put("reason", reason))
            prefs.edit().putString(KEY, list.toString()).apply()
        }

        val body = "Order #$display was cancelled by admin." +
            (if (reason.isNotEmpty()) "\nReason: $reason" else "")
        postNotification(context, body)
        main.post {
            startRing(context)
            showCard(context, orderId, body)
        }
    }

    /** Called when the app takes over (its own dialog rings) or on OK. */
    fun dismiss(context: Context) {
        main.post {
            stopRing()
            card?.let { v ->
                runCatching {
                    (context.getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(v)
                }
            }
            card = null
            runCatching {
                (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
                    .cancel(NOTIFICATION_ID)
            }
        }
    }

    private fun confirm(context: Context, orderId: String) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val list = runCatching { JSONArray(prefs.getString(KEY, "[]")) }.getOrDefault(JSONArray())
        val left = JSONArray()
        for (i in 0 until list.length()) {
            val e = list.optJSONObject(i) ?: continue
            if (e.optString("orderId") != orderId) left.put(e)
        }
        prefs.edit().putString(KEY, left.toString()).apply()
        dismiss(context)
    }

    private fun startRing(context: Context) {
        if (player != null) return
        try {
            val attributes = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            player = MediaPlayer.create(
                context, R.raw.qs_new_order_ring, attributes, AudioManager.AUDIO_SESSION_ID_GENERATE,
            )?.apply {
                isLooping = true
                setOnErrorListener { _, _, _ -> stopRing(); true }
                start()
            }
            stopper = Runnable { stopRing() }.also { main.postDelayed(it, MAX_RING_MS) }
        } catch (e: Exception) {
            Log.w(TAG, "ring failed: $e")
        }
    }

    private fun stopRing() {
        stopper?.let { main.removeCallbacks(it) }
        stopper = null
        player?.let { p -> runCatching { p.stop() }; runCatching { p.release() } }
        player = null
    }

    private fun showCard(context: Context, orderId: String, body: String) {
        if (!NewOrderOverlay.canDrawOverlay(context)) return
        val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        card?.let { runCatching { wm.removeView(it) } }

        fun dp(v: Int) = TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), context.resources.displayMetrics,
        ).toInt()

        val layout = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(16))
            background = GradientDrawable().apply {
                cornerRadius = dp(20).toFloat()
                setColor(Color.WHITE)
                setStroke(dp(2), Color.parseColor("#DC2626"))
            }
            elevation = dp(12).toFloat()
            addView(TextView(context).apply {
                text = "⚠️  Order cancelled by admin"
                setTextColor(Color.parseColor("#DC2626"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f)
                setTypeface(typeface, android.graphics.Typeface.BOLD)
            })
            addView(TextView(context).apply {
                text = "$body\nPlease stop preparing it."
                setTextColor(Color.parseColor("#171717"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                setPadding(0, dp(8), 0, dp(14))
            })
            addView(Button(context).apply {
                text = "OK, got it"
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
                background = GradientDrawable().apply {
                    cornerRadius = dp(24).toFloat()
                    setColor(Color.parseColor("#DC2626"))
                }
                setOnClickListener { confirm(context, orderId) }
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48)))
        }
        val wrapper = LinearLayout(context).apply {
            setPadding(dp(16), dp(48), dp(16), dp(16))
            addView(layout, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        }
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
            PixelFormat.TRANSLUCENT,
        ).apply { gravity = Gravity.TOP }
        try {
            wm.addView(wrapper, params)
            card = wrapper
        } catch (e: Exception) {
            Log.w(TAG, "card failed: $e")
        }
    }

    private fun postNotification(context: Context, body: String) {
        NewOrderNotifier.ensureChannel(context)
        val open = PendingIntent.getActivity(
            context,
            NOTIFICATION_ID,
            launchIntent(context).addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            ),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NewOrderNotifier.ALERT_CHANNEL_ID)
            .setSmallIcon(context.applicationInfo.icon)
            .setContentTitle("⚠️ Order cancelled by admin")
            .setContentText(body.lineSequence().first())
            .setStyle(NotificationCompat.BigTextStyle().bigText("$body\nOpen the app to confirm."))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setColor(0xFFDC2626.toInt())
            .setOngoing(true)
            // The ring is the MediaPlayer; the channel's chime would only
            // play over it.
            .setSilent(true)
            .setFullScreenIntent(open, true)
            .setContentIntent(open)
            .build()
        try {
            (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
                .notify(NOTIFICATION_ID, notification)
        } catch (e: SecurityException) {
            Log.w(TAG, "not permitted: $e")
        }
    }
}
