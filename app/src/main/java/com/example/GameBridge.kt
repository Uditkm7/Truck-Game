package com.example

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.webkit.JavascriptInterface

class GameBridge(
    private val context: Context,
    private val onTelemetryReceived: (String) -> Unit,
    private val onSaveBestDistance: (Float) -> Unit,
    private val onSaveCoins: (Int) -> Unit,
    private val isHapticsEnabled: () -> Boolean
) {
    private val vibrator: Vibrator? by lazy {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
        } catch (_: Exception) {
            null
        }
    }

    @JavascriptInterface
    fun onTelemetry(json: String) {
        onTelemetryReceived(json)
    }

    @JavascriptInterface
    fun saveBestDistance(bestKmStr: String) {
        val parsed = bestKmStr.toFloatOrNull() ?: return
        onSaveBestDistance(parsed)
    }

    @JavascriptInterface
    fun saveCoins(coinsStr: String) {
        val parsed = coinsStr.toIntOrNull() ?: return
        if (parsed >= 0) onSaveCoins(parsed)
    }

    @JavascriptInterface
    fun triggerHaptic(type: String) {
        if (!isHapticsEnabled()) return
        val vib = vibrator ?: return
        if (!vib.hasVibrator()) return
        try {
            val (durationMs, amplitude) = when (type) {
                "heavy" -> 115L to 220
                "dhaba" -> 60L to 160
                "bump" -> 38L to 120
                else -> 24L to 90
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vib.vibrate(VibrationEffect.createOneShot(durationMs, amplitude))
            } else {
                @Suppress("DEPRECATION")
                vib.vibrate(durationMs)
            }
        } catch (_: Exception) {
            // Safe fallback on devices without vibration hardware
        }
    }
}
