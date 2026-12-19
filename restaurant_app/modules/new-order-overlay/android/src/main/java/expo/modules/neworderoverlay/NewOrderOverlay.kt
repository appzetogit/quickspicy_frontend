package expo.modules.neworderoverlay

import android.animation.ObjectAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.CountDownTimer
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.WindowManager
import android.view.animation.LinearInterpolator
import android.widget.ProgressBar
import android.widget.TextView

/**
 * The incoming-order card, drawn directly by the window manager.
 *
 * Everything here runs in the app's own process off the FCM `RemoteMessage`, so
 * there is no Flutter engine, no background isolate and no cross-isolate
 * handoff involved in getting the order onto the screen. That handoff is what
 * failed repeatedly on device in the rider app ("key empty after 30 reads, 0
 * direct messages") and this exists to remove it rather than keep debugging it.
 *
 * An overlay rather than a custom notification because Android caps
 * notification layouts at roughly 256dp and this card is well past that; a
 * RemoteViews version would be clipped.
 *
 * The seller push carries no coordinates and no per-item images (see
 * `sendNewOrderToRestaurant` in the backend's order.helpers.js), so unlike the
 * rider's card there is no map and no thumbnail strip to bind.
 */
object NewOrderOverlay {
    private const val TAG = "NewOrderOverlay"

    /** Used only when the push carries no deadline of its own. */
    private const val DEFAULT_WINDOW_SECONDS = 30L

    private val main = Handler(Looper.getMainLooper())

    private var view: View? = null
    private var windowManager: WindowManager? = null
    private var timer: CountDownTimer? = null
    private var player: MediaPlayer? = null
    private var alarmWatchdog: Runnable? = null
    private var bellAnimator: ObjectAnimator? = null

    /**
     * The order currently on screen.
     *
     * The de-duplication key for the whole feature: the same order arriving
     * again — a duplicate push, both legs of the backend's two-message send,
     * both transports firing — refreshes the card in place instead of stacking
     * a second window or restarting the ringtone.
     */
    private var showingOrderId: String? = null

    /** The push behind the card on screen, to fall back to a notification. */
    private var showingData: Map<String, String>? = null

    /** Orders a newer one pushed back to the tray, where their copy must stay. Main thread only. */
    private val displacedIds = mutableSetOf<String>()

    fun wasDisplaced(orderId: String): Boolean = orderId in displacedIds

    /**
     * Preparation time the kitchen has dialled in on this card, in minutes.
     *
     * Seeded from the push and adjusted with the stepper. Lives here rather
     * than on the view so a rebind (the same order arriving on the second push
     * leg) does not throw away a choice already made.
     */
    private var chosenPrepMinutes: Int = 0

    fun canDrawOverlay(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)

    /**
     * Returns whether the card will be on screen.
     *
     * The caller uses this to decide whether to post the fallback notification
     * instead. Two alerts for one order is what made the screen look messy —
     * the notification was landing on top of the card.
     */
    @SuppressLint("InflateParams")
    fun show(context: Context, data: Map<String, String>): Boolean {
        val orderId = data.firstNonEmpty("orderMongoId", "orderId", "_id")
        if (orderId.isEmpty()) {
            Log.w(TAG, "[NEW_ORDER] push carries no order id — nothing to show")
            return false
        }
        if (!canDrawOverlay(context)) {
            Log.w(TAG, "[NEW_ORDER] 'Display over other apps' not granted — skipping overlay")
            return false
        }

        main.post {
            try {
                if (showingOrderId == orderId && view != null) {
                    Log.d(TAG, "[NEW_ORDER] $orderId already on screen — refreshing in place")
                    view?.let { bind(context, it, data, orderId) }
                    return@post
                }
                // Another order still waiting for its answer gives way to this
                // one: it goes back to the tray rather than vanishing unseen.
                val displaced = if (view != null) showingData else null
                dismissInternal()
                displaced?.let {
                    displacedIds.add(it.firstNonEmpty("orderMongoId", "_id", "orderId"))
                    NewOrderNotifier.post(context, it)
                }
                displacedIds.remove(orderId)
                showingOrderId = orderId
                showingData = data
                // A different order gets a fresh estimate; the seed happens in
                // bind() from that order's own push.
                chosenPrepMinutes = 0

                val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
                val card = LayoutInflater.from(context).inflate(R.layout.overlay_new_order, null)
                bind(context, card, data, orderId)

                wm.addView(card, layoutParams())
                windowManager = wm
                view = card

                startBellShake(card)
                startAlarm(context, data.remainingSeconds())
                startCountdown(data)
                // The server posts its own tray copy for ROMs where this never
                // runs. Ours is up, so that one goes — otherwise it sits on top
                // of the card.
                NewOrderNotifier.cancel(context, orderId)
                Log.d(TAG, "[NEW_ORDER_NOTIFICATION] overlay shown for $orderId")
            } catch (e: Exception) {
                // A window that fails to attach must not take the process with
                // it. The caller has already been told the overlay owns this
                // order, so the worst case is a missed card, not a crash.
                Log.e(TAG, "[NEW_ORDER] overlay failed: $e")
                showingOrderId = null
            }
        }
        return true
    }

    /** Called when the order is cancelled or otherwise withdrawn. */
    fun dismissFor(orderId: String) = main.post {
        if (showingOrderId == null || showingOrderId == orderId) dismissInternal()
    }

    fun dismiss() = main.post { dismissInternal() }

    // ------------------------------------------------------------------ bind

    private fun bind(context: Context, root: View, data: Map<String, String>, orderId: String) {
        // orderDisplayId is the readable code ("FOD-4535107229"); orderId is the
        // Mongo id the API keys on. Showing the Mongo id would give the
        // restaurant a reference that matches nothing they can look up.
        val display = data.firstNonEmpty("orderDisplayId", "orderNumber")
            .ifEmpty { "#" + orderId.takeLast(6).uppercase() }

        root.text(R.id.headline, "Order $display")

        root.text(
            R.id.customer_name,
            data.firstNonEmpty("customerName").ifEmpty { "Customer" },
        )
        root.text(R.id.customer_address, data.firstNonEmpty("address", "customerAddress"))

        val itemCount = data.firstNonEmpty("itemCount", "itemsCount", "totalItems")
        val itemsN = itemCount.toIntOrNull() ?: 0
        root.text(
            R.id.items_count,
            if (itemCount.isEmpty()) "Items" else "$itemCount ${if (itemsN == 1) "item" else "items"}",
        )
        // One dish per line, so the kitchen reads the order at a glance:
        // "2x Paneer Tikka, 1x Naan" → two lines.
        root.text(
            R.id.items_list,
            data.firstNonEmpty("itemsList").split(Regex(""",\s*(?=\d+\s*[x×])""")).joinToString("\n") { it.trim() } +
                // The customer's note to the kitchen, under the dishes it is about.
                data.firstNonEmpty("note").let { if (it.isEmpty()) "" else "\n📝 Note: $it" },
        )

        val total = data.firstNonEmpty("total", "orderValue")
        // Prepare time, straight from the push, and the only figure left in the
        // strip — the route map and the distance were removed as things the
        // kitchen does not act on. Hides when the backend has nothing rather
        // than printing a zero.
        val prep = data.firstNonEmpty("prepMinutes")
        val prepShown = prep.isNotEmpty() && (prep.toDoubleOrNull() ?: 0.0) > 0

        root.findViewById<View>(R.id.prep_block)?.visibility =
            if (prepShown) View.VISIBLE else View.GONE
        root.findViewById<View>(R.id.trip_strip)?.visibility =
            if (prepShown) View.VISIBLE else View.GONE

        if (prepShown) {
            // Seeded once per order. A rebind keeps whatever the kitchen has
            // already dialled in rather than snapping back to the push value.
            if (chosenPrepMinutes <= 0) {
                chosenPrepMinutes = prep.toDoubleOrNull()?.toInt() ?: PREP_DEFAULT_MINUTES
            }
            renderPrep(root)
            root.findViewById<View>(R.id.prep_minus)?.setOnClickListener {
                stepPrep(root, -PREP_STEP_MINUTES)
            }
            root.findViewById<View>(R.id.prep_plus)?.setOnClickListener {
                stepPrep(root, PREP_STEP_MINUTES)
            }
        }

        root.text(R.id.order_value, if (total.isEmpty()) "—" else "₹" + formatRupees(total))

        // Cash vs prepaid decides whether the restaurant is owed money at
        // handover, so it carries a word and a colour rather than a colour
        // alone. Blank rather than a guess when the push did not say: telling a
        // restaurant an order is prepaid on no evidence is how money goes
        // uncollected.
        val method = data.firstNonEmpty("paymentMethod").lowercase()
        root.findViewById<TextView>(R.id.payment_chip)?.apply {
            when {
                method.isEmpty() -> {
                    text = "—"
                    setTextColor(0xFF6B7280.toInt())
                }
                method == "cash" || method == "cod" || method == "razorpay_qr" -> {
                    text = "Cash"
                    setTextColor(0xFFB54708.toInt())
                }
                else -> {
                    text = "Prepaid"
                    setTextColor(0xFF16A34A.toInt())
                }
            }
        }

        root.findViewById<View>(R.id.btn_accept)?.setOnClickListener {
            Log.d(TAG, "[NEW_ORDER_NOTIFICATION] ACCEPT tapped for $orderId")
            stopAlarm()
            // The app owns the accept: it holds the auth token in encrypted
            // storage this process cannot read, and the restaurant needs the
            // order screen next anyway.
            openApp(context, orderId, autoAccept = true, prepMinutes = chosenPrepMinutes)
            dismissInternal()
        }
        root.findViewById<View>(R.id.btn_reject)?.setOnClickListener {
            Log.d(TAG, "[NEW_ORDER_NOTIFICATION] REJECT tapped for $orderId")
            stopAlarm()
            // Opens the app rather than declining from here: a rejection has to
            // carry a reason, and the reason sheet is Flutter's. Nothing is
            // sent until the restaurant picks one — backing out of that sheet
            // leaves the order exactly as it was, still inside its acceptance
            // window. (This process cannot call the API itself anyway; the auth
            // token lives in storage it cannot read.)
            openApp(context, orderId, autoAccept = false, autoReject = true)
            dismissInternal()
        }
        root.findViewById<View>(R.id.overlay_root)?.setOnClickListener {
            stopAlarm()
            openApp(context, orderId, autoAccept = false)
            dismissInternal()
        }
    }

    // -------------------------------------------------------------- lifecycle

    private fun layoutParams(): WindowManager.LayoutParams {
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }
        return WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            type,
            // NOT_FOCUSABLE keeps the keyboard and the app underneath usable;
            // the card still receives its own taps. WRAP_CONTENT above means
            // the window is exactly as tall as the card, so everything below it
            // belongs to whatever app the restaurant was already using.
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP
            y = 0
        }
    }

    private fun startCountdown(data: Map<String, String>) {
        val seconds = data.remainingSeconds()
        val totalMs = seconds * 1000
        val countdown = view?.findViewById<TextView>(R.id.countdown)
        val ring = view?.findViewById<CountdownRing>(R.id.countdown_ring)
        ring?.start(totalMs)

        var lastSecondShown = -1
        timer?.cancel()
        timer = object : CountDownTimer(totalMs, 1000L) {
            override fun onTick(msLeft: Long) {
                val left = (msLeft / 1000).toInt()
                if (left == lastSecondShown) return
                lastSecondShown = left
                val colour = if (left <= seconds * 0.3) "#DC2626" else "#16A34A"
                countdown?.setHtml(
                    "🕐  Accept within <font color='$colour'><b>$left</b></font> sec"
                )
            }

            override fun onFinish() {
                ring?.stop()
                countdown?.setHtml("🕐  <font color='#DC2626'><b>Expired</b></font>")
                Log.d(TAG, "[NEW_ORDER] offer expired on screen")
                stopAlarm()
                dismissInternal()
            }
        }.start()
    }

    /** Server-driven, exactly as the in-app card is. */
    private fun Map<String, String>.remainingSeconds(): Long {
        this["acceptanceDeadlineAt"]?.takeIf { it.isNotBlank() }?.let { raw ->
            runCatching {
                val deadline = java.time.Instant.parse(raw).toEpochMilli()
                val left = (deadline - System.currentTimeMillis()) / 1000
                // A push held in Doze arrives already past its deadline; opening
                // the card at zero is worse than opening it on the full window.
                if (left > 0) return left
            }
        }
        this["acceptTimeoutSeconds"]?.toLongOrNull()?.takeIf { it > 0 }?.let { return it }
        return DEFAULT_WINDOW_SECONDS
    }

    private fun startAlarm(context: Context, windowSeconds: Long) {
        stopAlarm()
        try {
            // Attributes passed to create(), not set afterwards: create()
            // already prepares the player, and setAudioAttributes is ignored
            // after prepare — so the alarm-stream routing is silently not
            // applied if it is set later.
            val attributes = AudioAttributes.Builder()
                // Alarm usage, so it is audible with media volume down.
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            player = MediaPlayer.create(
                context,
                // The new-order ringtone. Lives in res/raw rather than Flutter
                // assets because this overlay runs without a Flutter engine —
                // there is nothing to read an asset bundle here.
                R.raw.qs_new_order_ring,
                attributes,
                AudioManager.AUDIO_SESSION_ID_GENERATE,
            )?.apply {
                // A player that errors mid-loop would otherwise sit there
                // holding audio focus with nothing able to stop it.
                setOnErrorListener { _, what, extra ->
                    Log.w(TAG, "ringtone error $what/$extra — releasing")
                    stopAlarm()
                    true
                }
                isLooping = true
                start()
            }
            Log.d(TAG, "[NEW_ORDER] ringtone started")
        } catch (e: Exception) {
            Log.w(TAG, "ringtone failed: $e")
        }

        // Backstop. Every exit path already stops the alarm; this bounds it if
        // one is ever missed, because a ringtone that outlives its order is
        // worse than a missed order. Generous enough never to cut a live offer
        // short.
        alarmWatchdog?.let { main.removeCallbacks(it) }
        alarmWatchdog = main.postDelayedCompat((windowSeconds + 10) * 1000) {
            if (player != null) {
                Log.w(TAG, "[NEW_ORDER] alarm watchdog fired — forcing silence")
                stopAlarm()
            }
        }

        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE)
                    as VibratorManager).defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            // A bounded pattern, repeated a fixed number of times rather than
            // forever — a phone that will not stop buzzing is worse than a
            // missed order. `-1` is "do not repeat".
            val pattern = longArrayOf(0, 400, 300, 400, 900, 400, 300, 400)
            // USAGE_ALARM, exactly like the ringtone. Without attributes the
            // usage defaults to TOUCH, and Android drops a background process's
            // touch vibration outright — "Ignoring incoming vibration as
            // process ... is background" — which is precisely the case this
            // alert exists for. The call still "succeeds", so nothing surfaces.
            val vibeAttributes = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1), vibeAttributes)
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(pattern, -1, vibeAttributes)
            }
        } catch (e: Exception) {
            Log.w(TAG, "vibration failed: $e")
        }
    }

    /**
     * Silences the ringtone. Safe to call any number of times, from any state.
     *
     * The field is cleared FIRST, and only then is the local reference stopped.
     * The other way round, inside one swallowing try/catch, is a real bug: if
     * `stop()` throws — which a MediaPlayer in an error state does — `release()`
     * never runs, and the next line drops the only reference to a still-looping
     * player. Nothing can reach it again and it rings until the process dies.
     *
     * `release()` stops playback on its own, so it is the call that actually
     * matters and it gets its own try.
     */
    /**
     * Swings the bell badge for as long as the card is up.
     *
     * A real bell is a pendulum that gets struck and rings down, so the
     * keyframes decay — 16° to 2° — instead of oscillating evenly, which reads
     * as a buzz rather than a ring. The run ends on a stretch of zeros so there
     * is a beat of stillness before the next swing; a bell that never stops
     * moving stops being noticeable, which defeats the point.
     *
     * Linear interpolation on purpose: the default easing would re-shape every
     * keyframe interval and flatten the decay the amplitudes already describe.
     *
     * Pivot sits at the top of the badge, where a bell hangs from. Set inside
     * post {} because the view has no measured width until it is laid out, and
     * a pivot of 0,0 swings it around its corner.
     */
    private fun startBellShake(root: View) {
        stopBellShake()
        val bell = root.findViewById<View>(R.id.bell) ?: return
        bell.post {
            // The card may already be gone by the time this runs.
            if (view == null) return@post
            bell.pivotX = bell.width / 2f
            bell.pivotY = bell.height * 0.16f
            bellAnimator = ObjectAnimator.ofFloat(
                bell,
                View.ROTATION,
                0f, -16f, 13f, -10f, 7f, -4f, 2f, 0f,
                // The pause. Equal values with linear interpolation hold still.
                0f, 0f, 0f,
            ).apply {
                duration = 1700
                interpolator = LinearInterpolator()
                repeatCount = ObjectAnimator.INFINITE
                start()
            }
        }
    }

    /** Leaves the badge upright — a bell frozen mid-swing looks broken. */
    private fun stopBellShake() {
        bellAnimator?.cancel()
        bellAnimator = null
        view?.findViewById<View>(R.id.bell)?.rotation = 0f
    }

    private fun stopAlarm() {
        alarmWatchdog?.let { main.removeCallbacks(it) }
        alarmWatchdog = null

        val current = player ?: return
        player = null
        try {
            current.stop()
        } catch (e: Exception) {
            Log.w(TAG, "ringtone stop failed, releasing anyway: $e")
        }
        try {
            current.release()
        } catch (e: Exception) {
            Log.w(TAG, "ringtone release failed: $e")
        }
        Log.d(TAG, "[NEW_ORDER] ringtone stopped")
    }

    private fun dismissInternal() {
        timer?.cancel()
        timer = null
        stopBellShake()
        stopAlarm()
        val current = view
        val wm = windowManager
        view = null
        windowManager = null
        showingOrderId = null
        showingData = null
        if (current != null && wm != null) {
            try {
                wm.removeView(current)
            } catch (_: Exception) {
                // Already detached — nothing to undo.
            }
        }
    }

    // ------------------------------------------------------------- app handoff

    /**
     * Opens the app on the order the restaurant just answered.
     *
     * An EXPLICIT intent, not `getLaunchIntentForPackage`. That returns a bare
     * ACTION_MAIN/CATEGORY_LAUNCHER intent, and when the task already exists
     * Android treats it as "resume this task" and **never delivers the extras**
     * — so `consumeLaunchOrder` finds nothing, the accept never runs, and the
     * socket re-raises the card, ringing, with nothing left to resolve it.
     *
     * CLEAR_TOP + SINGLE_TOP against an explicit component guarantees the
     * running activity receives it through onNewIntent.
     */
    /** Clamped so the stepper cannot quote a delivery next week, or zero. */
    private fun stepPrep(root: View, delta: Int) {
        chosenPrepMinutes = (chosenPrepMinutes + delta)
            .coerceIn(PREP_MIN_MINUTES, PREP_MAX_MINUTES)
        renderPrep(root)
    }

    private fun renderPrep(root: View) {
        root.text(R.id.prep_time, "$chosenPrepMinutes mins")
        // Dimmed rather than hidden at the ends: a button that vanishes shifts
        // everything beside it, and the row is read at a glance mid-service.
        root.findViewById<View>(R.id.prep_minus)?.alpha =
            if (chosenPrepMinutes > PREP_MIN_MINUTES) 1f else 0.35f
        root.findViewById<View>(R.id.prep_plus)?.alpha =
            if (chosenPrepMinutes < PREP_MAX_MINUTES) 1f else 0.35f
    }

    /**
     * The last tap on the card, kept here as well as in the launch intent:
     * React Native's activity does not always have the new intent in place
     * when JS asks for it on resume, and a lost handoff re-asked an answered order.
     */
    data class Handoff(val orderId: String, val autoAccept: Boolean, val prepMinutes: Int, val autoReject: Boolean)

    @Volatile
    var pendingHandoff: Handoff? = null

    private fun openApp(
        context: Context,
        orderId: String,
        autoAccept: Boolean,
        prepMinutes: Int = 0,
        autoReject: Boolean = false,
    ) {
        pendingHandoff = Handoff(orderId, autoAccept, prepMinutes, autoReject)
        val intent = launchIntent(context).apply {
            addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
            )
            putExtra(EXTRA_ORDER_ID, orderId)
            putExtra(EXTRA_AUTO_ACCEPT, autoAccept)
            putExtra(EXTRA_AUTO_REJECT, autoReject)
            // 0 means "the kitchen did not choose" — the app omits it and the
            // order keeps whatever the backend already quoted.
            putExtra(EXTRA_PREP_MINUTES, prepMinutes)
        }
        context.startActivity(intent)
    }

    /**
     * Rejections the app has not reported to the server yet.
     *
     * Plain preferences on purpose: an order id is not a credential, and this
     * process cannot read the encrypted store the auth token lives in. The
     * order payload is deliberately NOT persisted — that is the cross-process
     * handoff whose failure this whole design exists to avoid.
     */
    private fun queueRejection(context: Context, orderId: String) {
        val prefs = context.getSharedPreferences(REJECT_PREFS, Context.MODE_PRIVATE)
        val queued = prefs.getStringSet(REJECT_KEY, emptySet())!!.toMutableSet()
        queued.add(orderId)
        prefs.edit().putStringSet(REJECT_KEY, queued).apply()
    }

    const val EXTRA_ORDER_ID = "quickspicy.newOrderId"
    const val EXTRA_AUTO_ACCEPT = "quickspicy.autoAccept"
    const val EXTRA_AUTO_REJECT = "quickspicy.autoReject"
    const val EXTRA_PREP_MINUTES = "quickspicy.prepMinutes"

    private const val PREP_STEP_MINUTES = 1
    private const val PREP_MIN_MINUTES = 1
    private const val PREP_MAX_MINUTES = 180
    /** Only reached when the push carries no usable value. */
    private const val PREP_DEFAULT_MINUTES = 10
    const val REJECT_PREFS = "quickspicy_overlay"
    const val REJECT_KEY = "pending_rejections"

}

/** Post-delayed that hands back the Runnable, so it can be cancelled. */
private fun Handler.postDelayedCompat(delayMs: Long, action: () -> Unit): Runnable {
    val runnable = Runnable { action() }
    postDelayed(runnable, delayMs)
    return runnable
}

private fun View.text(id: Int, value: String) {
    findViewById<TextView>(id)?.text = value
}

private fun TextView.setHtml(value: String) {
    text = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        android.text.Html.fromHtml(value, android.text.Html.FROM_HTML_MODE_LEGACY)
    } else {
        @Suppress("DEPRECATION")
        android.text.Html.fromHtml(value)
    }
}

internal fun Map<String, String>.firstNonEmpty(vararg keys: String): String {
    for (key in keys) {
        val value = this[key]?.trim()
        if (!value.isNullOrEmpty()) return value
    }
    return ""
}

/**
 * A push amount for display: paise only when there are any. "92.5" → "92.50",
 * "92.0" → "92"; anything that is not a number is shown as sent. The popup
 * printed the raw "92.5".
 */
internal fun formatRupees(raw: String): String {
    val value = raw.trim().toDoubleOrNull() ?: return raw
    val paise = Math.round(value * 100)
    return if (paise % 100 == 0L) (paise / 100).toString()
    else String.format(java.util.Locale.US, "%.2f", paise / 100.0)
}
