package com.example

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.display.DisplayManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.util.Log
import android.view.Display
import android.view.Surface
import android.view.View
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.example.ui.GameHudScreen
import com.example.ui.theme.HighwayDhabaTheme
import com.example.ui.theme.NightVoid
import kotlinx.coroutines.launch
import org.json.JSONObject

class MainActivity : ComponentActivity(), SensorEventListener {

    private val viewModel: GameViewModel by viewModels()
    private lateinit var prefs: SharedPreferences
    private var webView: WebView? = null
    private var sensorManager: SensorManager? = null
    private var accelerometer: Sensor? = null
    private var smoothedTilt = 0f
    private var isStreamingTile = false
    private var lastStreamMs = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()

        prefs = getSharedPreferences("highway_dhaba_prefs", Context.MODE_PRIVATE)
        val savedBest = prefs.getFloat(KEY_BEST_KM, 0f)
        val savedQuality = prefs.getString(KEY_QUALITY, GraphicsQuality.BALANCED.key) ?: GraphicsQuality.BALANCED.key
        val savedWeather = prefs.getString(KEY_WEATHER, WeatherMood.SUNNY_DAY.key) ?: WeatherMood.SUNNY_DAY.key
        val savedSound = prefs.getBoolean(KEY_SOUND, true)
        val savedHaptics = prefs.getBoolean(KEY_HAPTICS, true)
        val legacyTilt = prefs.getBoolean(KEY_TILT, false)
        val savedSteerMode = prefs.getString(
            KEY_STEER_MODE,
            if (legacyTilt) SteerMode.TILT.key else SteerMode.BUTTONS.key
        ) ?: SteerMode.BUTTONS.key
        val savedCoins = prefs.getInt(KEY_COINS, 0)
        val savedPaint = prefs.getString(KEY_PAINT, TruckPaint.CRIMSON.key) ?: TruckPaint.CRIMSON.key
        val savedBeam = prefs.getString(KEY_BEAM, BeamTint.HALOGEN.key) ?: BeamTint.HALOGEN.key
        val savedEngine = prefs.getString(KEY_ENGINE, EngineTune.STOCK.key) ?: EngineTune.STOCK.key
        val savedVehicle = prefs.getString(KEY_VEHICLE, VehicleType.BIKE.key) ?: VehicleType.BIKE.key
        val savedUnlocked = prefs.getStringSet(KEY_UNLOCKED, emptySet())?.toSet() ?: emptySet()

        viewModel.setInitialPreferences(
            bestKm = savedBest,
            qualityKey = savedQuality,
            weatherKey = savedWeather,
            soundOn = savedSound,
            hapticsOn = savedHaptics,
            steerModeKey = savedSteerMode,
            coins = savedCoins,
            paintKey = savedPaint,
            beamKey = savedBeam,
            engineKey = savedEngine,
            vehicleKey = savedVehicle,
            unlockedIds = savedUnlocked
        )

        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        accelerometer = sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val s = viewModel.uiState.value
                when {
                    s.mapModalOpen -> viewModel.setMapModalOpen(false)
                    s.garageOpen -> viewModel.setGarageOpen(false)
                    s.mode == GameMode.PLAYING -> callJs("window.HighwayGame && window.HighwayGame.pause();")
                    s.mode == GameMode.PAUSED -> callJs("window.HighwayGame && window.HighwayGame.resume();")
                    else -> {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        })

        setContent {
            HighwayDhabaTheme {
                val uiState by viewModel.uiState.collectAsStateWithLifecycle()
                val locationPermissionLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.RequestMultiplePermissions()
                ) { permissions ->
                    val granted = permissions[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
                        permissions[Manifest.permission.ACCESS_COARSE_LOCATION] == true
                    if (granted) {
                        loadCurrentGpsLocation()
                    } else {
                        viewModel.setMapLoading(
                            loading = false,
                            error = "Location permission denied. Search or pick a city."
                        )
                    }
                }

                DisposableEffect(Unit) {
                    onDispose {
                        webView?.destroy()
                        webView = null
                    }
                }

                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(NightVoid)
                ) {
                    AndroidView(
                        modifier = Modifier.fillMaxSize(),
                        factory = { ctx -> createGameWebView(ctx) }
                    )

                    GameHudScreen(
                        state = uiState,
                        onStart = { callJs("window.HighwayGame && window.HighwayGame.start();") },
                        onPause = { callJs("window.HighwayGame && window.HighwayGame.pause();") },
                        onResume = { callJs("window.HighwayGame && window.HighwayGame.resume();") },
                        onRestart = { callJs("window.HighwayGame && window.HighwayGame.restart();") },
                        onInput = { key, active ->
                            callJs("window.HighwayGame && window.HighwayGame.setInput('$key', $active);")
                        },
                        onToggleBeam = { callJs("window.HighwayGame && window.HighwayGame.toggleBeam();") },
                        onCycleCamera = { callJs("window.HighwayGame && window.HighwayGame.cycleCamera();") },
                        onSelectQuality = { q ->
                            prefs.edit().putString(KEY_QUALITY, q.key).apply()
                            callJs("window.HighwayGame && window.HighwayGame.setQuality('${q.key}');")
                        },
                        onSelectWeather = { w ->
                            prefs.edit().putString(KEY_WEATHER, w.key).apply()
                            callJs("window.HighwayGame && window.HighwayGame.setWeather('${w.key}');")
                        },
                        onToggleSound = { on ->
                            prefs.edit().putBoolean(KEY_SOUND, on).apply()
                            callJs("window.HighwayGame && window.HighwayGame.setSound($on);")
                        },
                        onToggleHaptics = { on ->
                            prefs.edit().putBoolean(KEY_HAPTICS, on).apply()
                            callJs("window.HighwayGame && window.HighwayGame.setHaptics($on);")
                        },
                        onSelectSteerMode = { sm ->
                            prefs.edit()
                                .putString(KEY_STEER_MODE, sm.key)
                                .putBoolean(KEY_TILT, sm == SteerMode.TILT)
                                .apply()
                            viewModel.setSteerMode(sm)
                            val useTilt = sm == SteerMode.TILT
                            val useWheel = sm == SteerMode.WHEEL
                            callJs("window.HighwayGame && (window.HighwayGame.setUseTilt($useTilt), window.HighwayGame.setUseWheel($useWheel));")
                            updateTiltRegistration(useTilt)
                        },
                        onSteerWheelValue = { v ->
                            callJs("window.HighwayGame && window.HighwayGame.setWheelSteer(${"%.3f".format(v)});")
                        },
                        onToggleAutoDrs = { on ->
                            prefs.edit().putBoolean(KEY_AUTO_DRS, on).apply()
                            callJs("window.HighwayGame && window.HighwayGame.setAutoDrs($on);")
                        },
                        onOpenGarage = { viewModel.setGarageOpen(true) },
                        onCloseGarage = { viewModel.setGarageOpen(false) },
                        onSelectVehicle = { v ->
                            viewModel.selectVehicle(v)
                            persistAndSyncGarage()
                        },
                        onSelectPaint = { paint ->
                            if (viewModel.selectOrBuyPaint(paint)) persistAndSyncGarage()
                        },
                        onSelectBeam = { beam ->
                            if (viewModel.selectOrBuyBeam(beam)) persistAndSyncGarage()
                        },
                        onSelectEngine = { tune ->
                            if (viewModel.selectOrBuyEngine(tune)) persistAndSyncGarage()
                        },
                        onOpenRealMap = { viewModel.setMapModalOpen(true) },
                        onCloseRealMap = { viewModel.setMapModalOpen(false) },
                        onSearchPlace = { query -> searchRealPlaces(query) },
                        onSelectPlace = { place -> loadRealPlace(place) },
                        onUseGps = {
                            val hasFine = ContextCompat.checkSelfPermission(
                                this@MainActivity,
                                Manifest.permission.ACCESS_FINE_LOCATION
                            ) == PackageManager.PERMISSION_GRANTED
                            val hasCoarse = ContextCompat.checkSelfPermission(
                                this@MainActivity,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                            ) == PackageManager.PERMISSION_GRANTED
                            if (hasFine || hasCoarse) {
                                loadCurrentGpsLocation()
                            } else {
                                locationPermissionLauncher.launch(
                                    arrayOf(
                                        Manifest.permission.ACCESS_FINE_LOCATION,
                                        Manifest.permission.ACCESS_COARSE_LOCATION
                                    )
                                )
                            }
                        },
                        onExitRealMap = { exitRealMapMode() }
                    )
                }
            }
        }
    }

    private fun searchRealPlaces(query: String) {
        val trimmed = query.trim()
        if (trimmed.length < 2) {
            viewModel.setMapSearchResults(emptyList(), error = "Enter at least 2 characters.")
            return
        }
        viewModel.setMapSearching(true)
        lifecycleScope.launch {
            RealMapRepository.searchPlaces(trimmed)
                .onSuccess { results ->
                    val err = if (results.isEmpty()) "No matching place found. Try another name." else ""
                    viewModel.setMapSearchResults(results, error = err)
                }
                .onFailure {
                    viewModel.setMapSearchResults(
                        emptyList(),
                        error = "Search failed. Check internet connection."
                    )
                }
        }
    }

    private fun loadRealPlace(place: PlaceSearchResult) {
        viewModel.setMapLoading(loading = true, status = "Loading ${place.name}...")
        lifecycleScope.launch {
            RealMapRepository.fetchMapArea(place.name, place.lat, place.lon)
                .onSuccess { bundle ->
                    if (bundle.roadCount == 0) {
                        viewModel.setMapLoading(
                            loading = false,
                            error = "No drivable roads found here. Try a nearby town or city."
                        )
                        return@onSuccess
                    }
                    val quotedJson = JSONObject.quote(bundle.payloadJson)
                    callJs("window.HighwayGame && window.HighwayGame.loadRealMap($quotedJson);")
                    val elevSpan = bundle.maxElevM - bundle.minElevM
                    val summary = "${bundle.roadCount} roads • ${bundle.buildingCount} bldgs • ${elevSpan}m climb"
                    viewModel.onRealMapLoaded(bundle.placeName, summary)
                }
                .onFailure {
                    viewModel.setMapLoading(
                        loading = false,
                        error = "Could not load real map data. Check internet and retry."
                    )
                }
        }
    }

    @SuppressLint("MissingPermission")
    private fun loadCurrentGpsLocation() {
        val hasFine = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val hasCoarse = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasFine && !hasCoarse) {
            viewModel.setMapLoading(
                loading = false,
                error = "Location permission required for GPS."
            )
            return
        }

        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (lm == null) {
            viewModel.setMapLoading(
                loading = false,
                error = "Location service unavailable. Search or pick a city."
            )
            return
        }

        val providers = buildList {
            if (hasFine && lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                add(LocationManager.GPS_PROVIDER)
            }
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                add(LocationManager.NETWORK_PROVIDER)
            }
            add(LocationManager.PASSIVE_PROVIDER)
        }

        val bestLast = providers.mapNotNull { provider ->
            runCatching { lm.getLastKnownLocation(provider) }.getOrNull()
        }.maxByOrNull { it.time }

        if (bestLast != null) {
            loadFromGpsLocation(bestLast)
            return
        }

        val activeProvider = providers.firstOrNull { it != LocationManager.PASSIVE_PROVIDER }
        if (activeProvider == null) {
            viewModel.setMapLoading(
                loading = false,
                error = "Turn on device GPS or search a city manually."
            )
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            viewModel.setMapLoading(loading = true, status = "Acquiring GPS fix...")
            val signal = CancellationSignal()
            runCatching {
                lm.getCurrentLocation(activeProvider, signal, mainExecutor) { loc ->
                    if (loc != null) {
                        loadFromGpsLocation(loc)
                    } else {
                        viewModel.setMapLoading(
                            loading = false,
                            error = "Could not get GPS fix. Search or pick a quick spot."
                        )
                    }
                }
            }.onFailure {
                viewModel.setMapLoading(
                    loading = false,
                    error = "GPS lookup failed. Search or pick a quick spot."
                )
            }
        } else {
            viewModel.setMapLoading(
                loading = false,
                error = "No cached GPS fix yet. Search or pick a quick spot."
            )
        }
    }

    private fun loadFromGpsLocation(location: Location) {
        val place = PlaceSearchResult(
            name = "My GPS Area",
            subtitle = "${"%.4f".format(location.latitude)}, ${"%.4f".format(location.longitude)}",
            lat = location.latitude,
            lon = location.longitude
        )
        loadRealPlace(place)
    }

    private fun exitRealMapMode() {
        viewModel.onExitRealMap()
        callJs("window.HighwayGame && window.HighwayGame.exitRealMap();")
    }

    private fun maybeStreamNextRealTile(rawJson: String) {
        if (isStreamingTile) return
        val now = System.currentTimeMillis()
        if (now - lastStreamMs < 35_000L) return
        val edge = runCatching { JSONObject(rawJson).optJSONArray("edgeTile") }.getOrNull() ?: return
        if (edge.length() < 2) return
        val nextLat = edge.optDouble(0, Double.NaN)
        val nextLon = edge.optDouble(1, Double.NaN)
        if (nextLat.isNaN() || nextLon.isNaN()) return

        isStreamingTile = true
        lastStreamMs = now
        val areaLabel = viewModel.uiState.value.mapName.ifBlank { "Next Area" }
        lifecycleScope.launch {
            RealMapRepository.fetchMapArea(areaLabel, nextLat, nextLon)
                .onSuccess { bundle ->
                    if (bundle.roadCount > 0 && viewModel.uiState.value.worldMode == "REAL") {
                        val quotedJson = JSONObject.quote(bundle.payloadJson)
                        callJs("window.HighwayGame && window.HighwayGame.loadRealMap($quotedJson, true);")
                        val elevSpan = bundle.maxElevM - bundle.minElevM
                        viewModel.onRealMapLoaded(
                            bundle.placeName,
                            "${bundle.roadCount} roads • ${bundle.buildingCount} bldgs • ${elevSpan}m climb"
                        )
                    }
                }
            isStreamingTile = false
        }
    }

    private fun persistAndSyncGarage() {
        val s = viewModel.uiState.value
        prefs.edit()
            .putInt(KEY_COINS, s.coins)
            .putString(KEY_PAINT, s.paint.key)
            .putString(KEY_BEAM, s.beamTint.key)
            .putString(KEY_ENGINE, s.engine.key)
            .putString(KEY_VEHICLE, s.vehicle.key)
            .putStringSet(KEY_UNLOCKED, s.unlockedIds)
            .apply()
        callJs(
            "window.HighwayGame && (" +
                "window.HighwayGame.setCoins(${s.coins})," +
                "window.HighwayGame.setGarage('${s.paint.key}','${s.beamTint.key}','${s.engine.key}','${s.vehicle.key}')" +
            ");"
        )
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createGameWebView(context: Context): WebView {
        val bridge = GameBridge(
            context = context.applicationContext,
            onTelemetryReceived = { json ->
                runOnUiThread {
                    viewModel.updateFromTelemetryJson(json)
                    maybeStreamNextRealTile(json)
                }
            },
            onSaveBestDistance = { bestKm ->
                val cur = prefs.getFloat(KEY_BEST_KM, 0f)
                if (bestKm > cur) {
                    prefs.edit().putFloat(KEY_BEST_KM, bestKm).apply()
                }
            },
            onSaveCoins = { coins ->
                prefs.edit().putInt(KEY_COINS, coins).apply()
            },
            isHapticsEnabled = { viewModel.uiState.value.hapticsOn }
        )

        return WebView(context).apply {
            // Do NOT force LAYER_TYPE_HARDWARE on WebView — manifest hardwareAccelerated="true"
            // lets Chromium's GPU compositor present WebGL directly without blanking the canvas
            // on ColorOS / Mali / Adreno Android WebViews.
            setBackgroundColor(android.graphics.Color.parseColor("#7BB4E0"))
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = true
                allowFileAccessFromFileURLs = true
                allowUniversalAccessFromFileURLs = false
                cacheMode = WebSettings.LOAD_NO_CACHE
                mediaPlaybackRequiresUserGesture = false
                useWideViewPort = false
                loadWithOverviewMode = false
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
            }

            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(msg: ConsoleMessage): Boolean {
                    val text = "${msg.message()} (${msg.sourceId()}:${msg.lineNumber()})"
                    when (msg.messageLevel()) {
                        ConsoleMessage.MessageLevel.ERROR -> Log.e("HighwayWebGL", text)
                        ConsoleMessage.MessageLevel.WARNING -> Log.w("HighwayWebGL", text)
                        else -> Log.i("HighwayWebGL", text)
                    }
                    return true
                }
            }
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    val s = viewModel.uiState.value
                    val hasManualQuality = prefs.contains(KEY_QUALITY)
                    val savedAutoDrs = prefs.getBoolean(KEY_AUTO_DRS, true)
                    val initQualityScript = if (hasManualQuality) {
                        "window.HighwayGame.setQuality('${s.quality.key}')"
                    } else {
                        "window.HighwayGame.setQuality(window.HighwayGame.getRecommendedQuality())"
                    }
                    val useTilt = s.steerMode == SteerMode.TILT
                    val useWheel = s.steerMode == SteerMode.WHEEL
                    callJs(
                        "window.HighwayGame && (" +
                            "window.HighwayGame.initBest(${s.bestDistKm})," +
                            "window.HighwayGame.initProgress(${s.coins},'${s.paint.key}','${s.beamTint.key}','${s.engine.key}','${s.vehicle.key}')," +
                            "$initQualityScript," +
                            "window.HighwayGame.setWeather('${s.weather.key}')," +
                            "window.HighwayGame.setSound(${s.soundOn})," +
                            "window.HighwayGame.setHaptics(${s.hapticsOn})," +
                            "window.HighwayGame.setUseTilt($useTilt)," +
                            "window.HighwayGame.setUseWheel($useWheel)," +
                            "window.HighwayGame.setAutoDrs($savedAutoDrs)" +
                        ");"
                    )
                }

                override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                    // Graceful recovery on extreme low-RAM Android devices instead of crashing the app
                    view?.destroy()
                    webView = null
                    recreate()
                    return true
                }
            }

            addJavascriptInterface(bridge, "AndroidBridge")
            loadUrl("file:///android_asset/game.html")
            webView = this
        }
    }

    private fun callJs(script: String) {
        webView?.post {
            webView?.evaluateJavascript(script, null)
        }
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
    }

    private fun updateTiltRegistration(enable: Boolean) {
        sensorManager?.unregisterListener(this)
        if (enable && accelerometer != null) {
            sensorManager?.registerListener(this, accelerometer, SensorManager.SENSOR_DELAY_GAME)
        } else {
            smoothedTilt = 0f
            callJs("window.HighwayGame && window.HighwayGame.setTilt(0);")
        }
    }

    override fun onSensorChanged(event: SensorEvent?) {
        if (event?.sensor?.type != Sensor.TYPE_ACCELEROMETER) return
        if (viewModel.uiState.value.steerMode != SteerMode.TILT || viewModel.uiState.value.mode != GameMode.PLAYING) return

        val displayManager = getSystemService(DisplayManager::class.java)
        val rotation = displayManager?.getDisplay(Display.DEFAULT_DISPLAY)?.rotation ?: Surface.ROTATION_0

        val rawSteer = when (rotation) {
            Surface.ROTATION_90 -> event.values[1] / 6.0f
            Surface.ROTATION_270 -> -event.values[1] / 6.0f
            Surface.ROTATION_180 -> event.values[0] / 6.0f
            else -> -event.values[0] / 6.0f
        }
        val clamped = rawSteer.coerceIn(-1f, 1f)
        val deadzone = if (kotlin.math.abs(clamped) < 0.08f) 0f else clamped
        smoothedTilt += (deadzone - smoothedTilt) * 0.22f
        callJs("window.HighwayGame && window.HighwayGame.setTilt(${"%.3f".format(smoothedTilt)});")
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
        webView?.onResume()
        callJs("window.HighwayGame && window.HighwayGame.onAppResume && window.HighwayGame.onAppResume();")
        if (viewModel.uiState.value.steerMode == SteerMode.TILT) {
            updateTiltRegistration(true)
        }
    }

    override fun onPause() {
        super.onPause()
        sensorManager?.unregisterListener(this)
        if (viewModel.uiState.value.mode == GameMode.PLAYING) {
            callJs("window.HighwayGame && window.HighwayGame.pause();")
        }
        webView?.onPause()
    }

    @Suppress("DEPRECATION")
    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        // Only downscale during genuine active-app memory pressure, NOT on TRIM_MEMORY_UI_HIDDEN (20)
        when (level) {
            TRIM_MEMORY_RUNNING_CRITICAL ->
                callJs("window.HighwayGame && window.HighwayGame.onMemoryPressure(15);")
            TRIM_MEMORY_RUNNING_LOW ->
                callJs("window.HighwayGame && window.HighwayGame.onMemoryPressure(10);")
        }
    }

    companion object {
        private const val KEY_BEST_KM = "best_distance_km"
        private const val KEY_QUALITY = "graphics_quality"
        private const val KEY_WEATHER = "weather_mood"
        private const val KEY_SOUND = "sound_enabled"
        private const val KEY_HAPTICS = "haptics_enabled"
        private const val KEY_TILT = "tilt_steering"
        private const val KEY_STEER_MODE = "steer_mode"
        private const val KEY_AUTO_DRS = "auto_drs_enabled"
        private const val KEY_COINS = "coins_balance"
        private const val KEY_PAINT = "garage_paint"
        private const val KEY_BEAM = "garage_beam"
        private const val KEY_ENGINE = "garage_engine"
        private const val KEY_VEHICLE = "garage_vehicle"
        private const val KEY_UNLOCKED = "garage_unlocked"
    }
}
