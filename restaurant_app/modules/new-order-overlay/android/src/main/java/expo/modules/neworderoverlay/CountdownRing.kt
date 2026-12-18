package expo.modules.neworderoverlay

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View
import android.view.animation.LinearInterpolator

/**
 * The shrinking green ring around the bell on the order card.
 *
 * Drawn rather than assembled from a `<shape android:shape="ring">` behind a
 * `ProgressBar`: that route needs innerRadiusRatio/thicknessRatio guessed
 * against the view box, gives no anti-aliasing on the sweep, and still cannot
 * round the cap. An arc is a dozen lines and exact.
 *
 * Animated from its own ValueAnimator rather than from the card's
 * `CountDownTimer`, which ticks once a second — a ring that jumps in
 * one-second steps reads as stuttering, and the whole point of the ring is that
 * it is the smooth, glanceable half of the countdown while the digits are the
 * precise half. Both start together and run for the same window, so they agree.
 */
class CountdownRing @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0,
) : View(context, attrs, defStyleAttr) {

    private val density = resources.displayMetrics.density
    private val strokeWidth = 4f * density

    /** Sits just outside the bell badge, which the card draws on top of this. */
    private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = this@CountdownRing.strokeWidth
        color = 0xFFFFFFFF.toInt() // Solid crisp white ring
    }

    private val progressPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = this@CountdownRing.strokeWidth
        strokeCap = Paint.Cap.ROUND
        color = 0xFF1EBE5D.toInt() // Vibrant green countdown arc
    }

    private val bounds = RectF()
    private var animator: ValueAnimator? = null

    /** 1 = full window left, 0 = expired. */
    var progress: Float = 1f
        set(value) {
            val clamped = value.coerceIn(0f, 1f)
            if (field == clamped) return
            field = clamped
            invalidate()
        }

    /** Runs the ring down over [durationMs], from wherever it currently is. */
    fun start(durationMs: Long) {
        stop()
        progress = 1f
        if (durationMs <= 0) {
            progress = 0f
            return
        }
        animator = ValueAnimator.ofFloat(1f, 0f).apply {
            duration = durationMs
            // Time passes at a constant rate; easing the ring would make it
            // disagree with the digits next to it.
            interpolator = LinearInterpolator()
            addUpdateListener { progress = it.animatedValue as Float }
            start()
        }
    }

    fun stop() {
        animator?.cancel()
        animator = null
    }

    override fun onDetachedFromWindow() {
        // The card is torn down by removeView, which is the only teardown this
        // gets — nothing else would ever stop the animator.
        stop()
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        // Half the stroke keeps the band inside the view; the extra dp stops the
        // anti-aliased outer edge landing exactly on the boundary, where a
        // view's own clip shaves a pixel off it.
        val inset = strokeWidth / 2f + density
        bounds.set(inset, inset, width - inset, height - inset)

        canvas.drawOval(bounds, trackPaint)
        if (progress <= 0f) return
        // From twelve o'clock, clockwise — the direction a clock hand sweeps,
        // so "less green left" reads as "less time left" without a legend.
        canvas.drawArc(bounds, -90f, 360f * progress, false, progressPaint)
    }
}
