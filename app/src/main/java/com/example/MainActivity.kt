package com.example

import android.annotation.SuppressLint
import android.content.Context
import android.content.SharedPreferences
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.display.DisplayManager
import android.os.Bundle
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
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.ui.GameHudScreen
import com.example.ui.theme.HighwayDhabaTheme
import com.example.ui.theme.NightVoid

class MainActivity : ComponentActivity(), SensorEventListener {

    private val viewModel: GameViewModel by viewModels()
    private lateinit var prefs: SharedPreferences
    private var webView: WebView? = null
    private var sensorManager: SensorManager? = null
    private var accelerometer: Sensor? = null
    private var smoothedTilt = 0f

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()

        prefs = getSharedPreferences("highway_dhaba_prefs", Context.MODE_PRIVATE)
        val savedBest = prefs.getFloat(KEY_BEST_KM, 0f)
        val savedQuality = prefs.getString(KEY_QUALITY, GraphicsQuality.BALANCED.key) ?: GraphicsQuality.BALANCED.key
        val savedWeather = prefs.getString(KEY_WEATHER, WeatherMood.NIGHT_RAIN.key) ?: WeatherMood.NIGHT_RAIN.key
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
            unlockedIds = savedUnlocked
        )

        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        accelerometer = sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val s = viewModel.uiState.value
                when {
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
                        onSelectPaint = { paint ->
                            if (viewModel.selectOrBuyPaint(paint)) persistAndSyncGarage()
                        },
                        onSelectBeam = { beam ->
                            if (viewModel.selectOrBuyBeam(beam)) persistAndSyncGarage()
                        },
                        onSelectEngine = { tune ->
                            if (viewModel.selectOrBuyEngine(tune)) persistAndSyncGarage()
                        }
                    )
                }
            }
        }
    }

    private fun persistAndSyncGarage() {
        val s = viewModel.uiState.value
        prefs.edit()
            .putInt(KEY_COINS, s.coins)
            .putString(KEY_PAINT, s.paint.key)
            .putString(KEY_BEAM, s.beamTint.key)
            .putString(KEY_ENGINE, s.engine.key)
            .putStringSet(KEY_UNLOCKED, s.unlockedIds)
            .apply()
        callJs(
            "window.HighwayGame && (" +
                "window.HighwayGame.setCoins(${s.coins})," +
                "window.HighwayGame.setGarage('${s.paint.key}','${s.beamTint.key}','${s.engine.key}')" +
            ");"
        )
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createGameWebView(context: Context): WebView {
        val bridge = GameBridge(
            context = context.applicationContext,
            onTelemetryReceived = { json ->
                runOnUiThread { viewModel.updateFromTelemetryJson(json) }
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
            setBackgroundColor(android.graphics.Color.parseColor("#060E18"))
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
                            "window.HighwayGame.initProgress(${s.coins},'${s.paint.key}','${s.beamTint.key}','${s.engine.key}')," +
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
        private const val KEY_UNLOCKED = "garage_unlocked"
    }
}
