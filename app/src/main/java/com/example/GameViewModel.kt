package com.example

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import org.json.JSONObject

enum class GameMode { MENU, PLAYING, PAUSED, GAMEOVER }

enum class GraphicsQuality(val key: String, val label: String) {
    LOW("LOW", "Low"),
    BALANCED("BALANCED", "Balanced"),
    HIGH("HIGH", "High")
}

enum class WeatherMood(val key: String, val label: String) {
    NIGHT_RAIN("NIGHT_RAIN", "Night Rain"),
    FOGGY_DUSK("FOGGY_DUSK", "Foggy Dusk"),
    CLEAR_NIGHT("CLEAR_NIGHT", "Clear Night")
}

data class GameUiState(
    val mode: GameMode = GameMode.MENU,
    val gameOverReason: String = "",
    val speedKmh: Int = 0,
    val gear: String = "N",
    val rpm: Float = 0.1f,
    val distKm: Float = 0f,
    val nextDhabaM: Int = 448,
    val fuel: Int = 100,
    val health: Int = 100,
    val score: Int = 0,
    val combo: Int = 1,
    val dhabasVisited: Int = 0,
    val bestDistKm: Float = 0f,
    val highBeam: Boolean = true,
    val cameraMode: Int = 0,
    val weather: WeatherMood = WeatherMood.NIGHT_RAIN,
    val quality: GraphicsQuality = GraphicsQuality.BALANCED,
    val soundOn: Boolean = true,
    val hapticsOn: Boolean = true,
    val tiltSteering: Boolean = false,
    val banner: String = "",
    val fps: Int = 60,
    val drsPct: Int = 100,
    val autoDrs: Boolean = true
) {
    val cameraLabel: String
        get() = when (cameraMode) {
            1 -> "LOW"
            2 -> "CAB"
            else -> "CHASE"
        }
}

class GameViewModel : ViewModel() {
    private val _uiState = MutableStateFlow(GameUiState())
    val uiState: StateFlow<GameUiState> = _uiState.asStateFlow()

    fun setInitialPreferences(
        bestKm: Float,
        qualityKey: String,
        weatherKey: String,
        soundOn: Boolean,
        hapticsOn: Boolean,
        tiltOn: Boolean
    ) {
        _uiState.update { cur ->
            cur.copy(
                bestDistKm = bestKm,
                quality = GraphicsQuality.entries.find { it.key == qualityKey } ?: GraphicsQuality.BALANCED,
                weather = WeatherMood.entries.find { it.key == weatherKey } ?: WeatherMood.NIGHT_RAIN,
                soundOn = soundOn,
                hapticsOn = hapticsOn,
                tiltSteering = tiltOn
            )
        }
    }

    fun updateFromTelemetryJson(rawJson: String) {
        try {
            val o = JSONObject(rawJson)
            val modeStr = o.optString("mode", "MENU")
            val parsedMode = when (modeStr) {
                "PLAYING" -> GameMode.PLAYING
                "PAUSED" -> GameMode.PAUSED
                "GAMEOVER" -> GameMode.GAMEOVER
                else -> GameMode.MENU
            }
            val weatherKey = o.optString("weather", "NIGHT_RAIN")
            val qualityKey = o.optString("quality", "BALANCED")

            _uiState.update { cur ->
                cur.copy(
                    mode = parsedMode,
                    gameOverReason = o.optString("reason", cur.gameOverReason),
                    speedKmh = o.optInt("speedKmh", cur.speedKmh),
                    gear = o.optString("gear", cur.gear),
                    rpm = o.optDouble("rpm", cur.rpm.toDouble()).toFloat().coerceIn(0f, 1f),
                    distKm = o.optDouble("distKm", cur.distKm.toDouble()).toFloat(),
                    nextDhabaM = o.optInt("nextDhabaM", cur.nextDhabaM),
                    fuel = o.optInt("fuel", cur.fuel).coerceIn(0, 100),
                    health = o.optInt("health", cur.health).coerceIn(0, 100),
                    score = o.optInt("score", cur.score),
                    combo = o.optInt("combo", cur.combo).coerceAtLeast(1),
                    dhabasVisited = o.optInt("dhabas", cur.dhabasVisited),
                    bestDistKm = maxOf(cur.bestDistKm, o.optDouble("bestKm", 0.0).toFloat()),
                    highBeam = o.optBoolean("highBeam", cur.highBeam),
                    cameraMode = o.optInt("cameraMode", cur.cameraMode),
                    weather = WeatherMood.entries.find { it.key == weatherKey } ?: cur.weather,
                    quality = GraphicsQuality.entries.find { it.key == qualityKey } ?: cur.quality,
                    soundOn = o.optBoolean("soundOn", cur.soundOn),
                    hapticsOn = o.optBoolean("hapticsOn", cur.hapticsOn),
                    banner = o.optString("banner", ""),
                    fps = o.optInt("fps", cur.fps).coerceIn(1, 240),
                    drsPct = o.optInt("drsPct", cur.drsPct).coerceIn(40, 100),
                    autoDrs = o.optBoolean("autoDrs", cur.autoDrs)
                )
            }
        } catch (_: Exception) {
            // Ignore malformed telemetry packets safely
        }
    }

    fun setTiltSteering(enabled: Boolean) {
        _uiState.update { it.copy(tiltSteering = enabled) }
    }
}
