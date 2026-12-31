package com.example

import androidx.compose.ui.graphics.Color
import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import org.json.JSONObject

enum class GameMode { MENU, PLAYING, PAUSED, GAMEOVER }

enum class SteerMode(val key: String, val label: String) {
    BUTTONS("BUTTONS", "Buttons"),
    WHEEL("WHEEL", "Wheel"),
    TILT("TILT", "Tilt")
}

enum class GraphicsQuality(val key: String, val label: String) {
    LOW("LOW", "Low"),
    BALANCED("BALANCED", "Balanced"),
    HIGH("HIGH", "High")
}

enum class WeatherMood(val key: String, val label: String) {
    SUNNY_DAY("SUNNY_DAY", "Sunny Day"),
    GOLDEN_HOUR("GOLDEN_HOUR", "Golden Hour"),
    DAY_RAIN("DAY_RAIN", "Day Rain")
}

enum class TruckPaint(
    val key: String,
    val label: String,
    val price: Int,
    val swatch: Color
) {
    CRIMSON("crimson", "Crimson NH-44", 0, Color(0xFFAE1A17)),
    INDIGO("indigo", "Royal Indigo", 250, Color(0xFF1A3DAE)),
    EMERALD("emerald", "Emerald Pine", 400, Color(0xFF147547)),
    SAFFRON("saffron", "Saffron Gold", 550, Color(0xFFDB7514)),
    STEALTH("stealth", "Midnight Matte", 800, Color(0xFF283242))
}

enum class BeamTint(
    val key: String,
    val label: String,
    val price: Int,
    val swatch: Color
) {
    HALOGEN("halogen", "Warm Halogen", 0, Color(0xFFFFEBAD)),
    CRYSTAL("crystal", "Crystal White", 300, Color(0xFFEBF5FF)),
    AMBER("amber", "Fog Amber", 450, Color(0xFFFFB542))
}

enum class EngineTune(
    val key: String,
    val label: String,
    val badge: String,
    val price: Int
) {
    STOCK("stock", "Stock", "115 km/h", 0),
    TURBO("turbo", "Turbo", "+12% Spd", 500),
    EXPRESS("express", "Express", "+22% Spd", 950)
}

enum class VehicleType(val key: String, val label: String) {
    BIKE("bike", "Bike + Rider"),
    TRUCK("truck", "Highway Truck")
}

data class RadarBlip(
    val dx: Float,
    val dz: Float,
    val kind: String // "d" = Dhaba, "p" = Petrol Pump, "T" = Truck/Bus, "c" = Car/Auto
)

data class RadarRoadSegment(
    val ax: Float,
    val az: Float,
    val bx: Float,
    val bz: Float,
    val tier: Int // 3 = highway, 2 = main, 1 = street/dirt
)

data class GameUiState(
    val mode: GameMode = GameMode.MENU,
    val gameOverReason: String = "",
    val speedKmh: Int = 0,
    val gear: String = "N",
    val rpm: Float = 0.1f,
    val distKm: Float = 0f,
    val nextDhabaM: Int = 74,
    val fuel: Int = 100,
    val health: Int = 100,
    val score: Int = 0,
    val coins: Int = 0,
    val combo: Int = 1,
    val dhabasVisited: Int = 0,
    val bestDistKm: Float = 0f,
    val highBeam: Boolean = false,
    val cameraMode: Int = 0,
    val weather: WeatherMood = WeatherMood.SUNNY_DAY,
    val quality: GraphicsQuality = GraphicsQuality.BALANCED,
    val steerMode: SteerMode = SteerMode.BUTTONS,
    val paint: TruckPaint = TruckPaint.CRIMSON,
    val beamTint: BeamTint = BeamTint.HALOGEN,
    val engine: EngineTune = EngineTune.STOCK,
    val vehicle: VehicleType = VehicleType.BIKE,
    val unlockedIds: Set<String> = DEFAULT_UNLOCKED,
    val garageOpen: Boolean = false,
    val soundOn: Boolean = true,
    val hapticsOn: Boolean = true,
    val banner: String = "",
    val hazard: String = "",
    val fps: Int = 60,
    val drsPct: Int = 100,
    val autoDrs: Boolean = true,
    val px: Float = 0f,
    val pz: Float = 0f,
    val headingDeg: Int = 0,
    val compass: String = "N",
    val onRoad: Boolean = true,
    val surface: String = "ROAD",
    val slip: Float = 0f,
    val gridStep: Float = 260f,
    val pois: List<RadarBlip> = emptyList(),
    val vehs: List<RadarBlip> = emptyList(),
    val worldMode: String = "OPEN",
    val mapName: String = "",
    val mapBiome: String = "",
    val mapModalOpen: Boolean = false,
    val mapSearching: Boolean = false,
    val mapLoading: Boolean = false,
    val mapStatus: String = "",
    val mapError: String = "",
    val mapResults: List<PlaceSearchResult> = emptyList(),
    val radarRoads: List<RadarRoadSegment> = emptyList()
) {
    val cameraLabel: String
        get() = when (cameraMode) {
            1 -> "LOW"
            2 -> if (vehicle == VehicleType.BIKE) "RIDER" else "CAB"
            else -> "CHASE"
        }

    companion object {
        val DEFAULT_UNLOCKED = setOf("paint:crimson", "beam:halogen", "engine:stock")
    }
}

class GameViewModel : ViewModel() {
    private val _uiState = MutableStateFlow(GameUiState())
    val uiState: StateFlow<GameUiState> = _uiState.asStateFlow()
    private var lastLocalGarageSyncMs = 0L

    fun setInitialPreferences(
        bestKm: Float,
        qualityKey: String,
        weatherKey: String,
        soundOn: Boolean,
        hapticsOn: Boolean,
        steerModeKey: String,
        coins: Int,
        paintKey: String,
        beamKey: String,
        engineKey: String,
        vehicleKey: String,
        unlockedIds: Set<String>
    ) {
        _uiState.update { cur ->
            cur.copy(
                bestDistKm = bestKm,
                quality = GraphicsQuality.entries.find { it.key == qualityKey } ?: GraphicsQuality.BALANCED,
                weather = WeatherMood.entries.find { it.key == weatherKey } ?: WeatherMood.SUNNY_DAY,
                soundOn = soundOn,
                hapticsOn = hapticsOn,
                steerMode = SteerMode.entries.find { it.key == steerModeKey } ?: SteerMode.BUTTONS,
                coins = coins.coerceAtLeast(0),
                paint = TruckPaint.entries.find { it.key == paintKey } ?: TruckPaint.CRIMSON,
                beamTint = BeamTint.entries.find { it.key == beamKey } ?: BeamTint.HALOGEN,
                engine = EngineTune.entries.find { it.key == engineKey } ?: EngineTune.STOCK,
                vehicle = VehicleType.entries.find { it.key == vehicleKey } ?: VehicleType.BIKE,
                unlockedIds = unlockedIds + GameUiState.DEFAULT_UNLOCKED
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
            val weatherKey = o.optString("weather", "SUNNY_DAY")
            val qualityKey = o.optString("quality", "BALANCED")
            val allowGarageSync = System.currentTimeMillis() - lastLocalGarageSyncMs > 500L
            val parsedPois = parseBlips(o.optJSONArray("pois"))
            val parsedVehs = parseBlips(o.optJSONArray("vehs"))
            val parsedRoads = parseRoadSegments(o.optJSONArray("rsegs"))

            _uiState.update { cur ->
                val incomingCoins = o.optInt("coins", cur.coins).coerceAtLeast(0)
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
                    coins = if (allowGarageSync && !cur.garageOpen) incomingCoins else cur.coins,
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
                    hazard = o.optString("hazard", ""),
                    fps = o.optInt("fps", cur.fps).coerceIn(1, 240),
                    drsPct = o.optInt("drsPct", cur.drsPct).coerceIn(40, 100),
                    autoDrs = o.optBoolean("autoDrs", cur.autoDrs),
                    px = o.optDouble("px", cur.px.toDouble()).toFloat(),
                    pz = o.optDouble("pz", cur.pz.toDouble()).toFloat(),
                    headingDeg = o.optInt("headingDeg", cur.headingDeg),
                    compass = o.optString("compass", cur.compass),
                    onRoad = o.optBoolean("onRoad", cur.onRoad),
                    surface = o.optString("surface", cur.surface),
                    slip = o.optDouble("slip", cur.slip.toDouble()).toFloat().coerceIn(0f, 1f),
                    gridStep = o.optDouble("gridStep", cur.gridStep.toDouble()).toFloat().coerceAtLeast(50f),
                    pois = parsedPois ?: cur.pois,
                    vehs = parsedVehs ?: cur.vehs,
                    worldMode = o.optString("worldMode", cur.worldMode),
                    mapName = o.optString("mapName", cur.mapName),
                    mapBiome = o.optString("mapBiome", cur.mapBiome),
                    radarRoads = parsedRoads ?: cur.radarRoads
                )
            }
        } catch (_: Exception) {
            // Ignore malformed telemetry packets safely
        }
    }

    private fun parseBlips(arr: org.json.JSONArray?): List<RadarBlip>? {
        if (arr == null) return null
        val out = ArrayList<RadarBlip>(arr.length())
        for (i in 0 until arr.length()) {
            val item = arr.optJSONArray(i) ?: continue
            if (item.length() < 3) continue
            out.add(
                RadarBlip(
                    dx = item.optDouble(0, 0.0).toFloat(),
                    dz = item.optDouble(1, 0.0).toFloat(),
                    kind = item.optString(2, "d")
                )
            )
        }
        return out
    }

    private fun parseRoadSegments(arr: org.json.JSONArray?): List<RadarRoadSegment>? {
        if (arr == null) return null
        val out = ArrayList<RadarRoadSegment>(arr.length())
        for (i in 0 until arr.length()) {
            val item = arr.optJSONArray(i) ?: continue
            if (item.length() < 5) continue
            out.add(
                RadarRoadSegment(
                    ax = item.optDouble(0, 0.0).toFloat(),
                    az = item.optDouble(1, 0.0).toFloat(),
                    bx = item.optDouble(2, 0.0).toFloat(),
                    bz = item.optDouble(3, 0.0).toFloat(),
                    tier = item.optInt(4, 1)
                )
            )
        }
        return out
    }

    fun setSteerMode(mode: SteerMode) {
        _uiState.update { it.copy(steerMode = mode) }
    }

    fun setGarageOpen(open: Boolean) {
        _uiState.update { it.copy(garageOpen = open) }
    }

    fun setMapModalOpen(open: Boolean) {
        _uiState.update { it.copy(mapModalOpen = open, mapError = if (open) "" else it.mapError) }
    }

    fun setMapSearching(loading: Boolean) {
        _uiState.update { it.copy(mapSearching = loading, mapError = if (loading) "" else it.mapError) }
    }

    fun setMapSearchResults(results: List<PlaceSearchResult>, error: String = "") {
        _uiState.update { it.copy(mapSearching = false, mapResults = results, mapError = error) }
    }

    fun setMapLoading(loading: Boolean, status: String = "", error: String = "") {
        _uiState.update { it.copy(mapLoading = loading, mapStatus = status, mapError = error) }
    }

    fun onRealMapLoaded(name: String, summary: String) {
        _uiState.update {
            it.copy(
                worldMode = "REAL",
                mapName = name,
                mapLoading = false,
                mapStatus = summary,
                mapError = "",
                mapModalOpen = false
            )
        }
    }

    fun onExitRealMap() {
        _uiState.update {
            it.copy(
                worldMode = "OPEN",
                mapName = "",
                mapBiome = "",
                mapStatus = "",
                radarRoads = emptyList(),
                mapModalOpen = false
            )
        }
    }

    fun selectVehicle(v: VehicleType) {
        lastLocalGarageSyncMs = System.currentTimeMillis()
        _uiState.update { it.copy(vehicle = v) }
    }

    fun selectOrBuyPaint(item: TruckPaint): Boolean {
        val id = "paint:${item.key}"
        var changed = false
        _uiState.update { cur ->
            when {
                cur.unlockedIds.contains(id) -> {
                    changed = true
                    lastLocalGarageSyncMs = System.currentTimeMillis()
                    cur.copy(paint = item)
                }
                cur.coins >= item.price -> {
                    changed = true
                    lastLocalGarageSyncMs = System.currentTimeMillis()
                    cur.copy(
                        coins = cur.coins - item.price,
                        paint = item,
                        unlockedIds = cur.unlockedIds + id
                    )
                }
                else -> cur
            }
        }
        return changed
    }

    fun selectOrBuyBeam(item: BeamTint): Boolean {
        val id = "beam:${item.key}"
        var changed = false
        _uiState.update { cur ->
            when {
                cur.unlockedIds.contains(id) -> {
                    changed = true
                    lastLocalGarageSyncMs = System.currentTimeMillis()
                    cur.copy(beamTint = item)
                }
                cur.coins >= item.price -> {
                    changed = true
                    lastLocalGarageSyncMs = System.currentTimeMillis()
                    cur.copy(
                        coins = cur.coins - item.price,
                        beamTint = item,
                        unlockedIds = cur.unlockedIds + id
                    )
                }
                else -> cur
            }
        }
        return changed
    }

    fun selectOrBuyEngine(item: EngineTune): Boolean {
        val id = "engine:${item.key}"
        var changed = false
        _uiState.update { cur ->
            when {
                cur.unlockedIds.contains(id) -> {
                    changed = true
                    lastLocalGarageSyncMs = System.currentTimeMillis()
                    cur.copy(engine = item)
                }
                cur.coins >= item.price -> {
                    changed = true
                    lastLocalGarageSyncMs = System.currentTimeMillis()
                    cur.copy(
                        coins = cur.coins - item.price,
                        engine = item,
                        unlockedIds = cur.unlockedIds + id
                    )
                }
                else -> cur
            }
        }
        return changed
    }
}
