package com.example.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.DirectionsCar
import androidx.compose.material.icons.filled.LocalGasStation
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Restaurant
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material.icons.filled.Vibration
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.rounded.Highlight
import com.example.PlaceSearchResult
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.BeamTint
import com.example.EngineTune
import com.example.GameMode
import com.example.GameUiState
import com.example.GraphicsQuality
import com.example.R
import com.example.SteerMode
import com.example.TruckPaint
import com.example.VehicleType
import com.example.WeatherMood
import com.example.ui.theme.DangerRed
import com.example.ui.theme.DhabaAmber
import com.example.ui.theme.DhabaEmerald
import com.example.ui.theme.DhabaMarigold
import com.example.ui.theme.GlassAmberBorder
import com.example.ui.theme.GlassBorder
import com.example.ui.theme.GlassSurface
import com.example.ui.theme.GlassSurfaceStrong
import com.example.ui.theme.NightVoid
import com.example.ui.theme.RainCyan
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary

@Composable
fun GameHudScreen(
    state: GameUiState,
    onStart: () -> Unit,
    onPause: () -> Unit,
    onResume: () -> Unit,
    onRestart: () -> Unit,
    onInput: (String, Boolean) -> Unit,
    onToggleBeam: () -> Unit,
    onCycleCamera: () -> Unit,
    onSelectQuality: (GraphicsQuality) -> Unit,
    onSelectWeather: (WeatherMood) -> Unit,
    onToggleSound: (Boolean) -> Unit,
    onToggleHaptics: (Boolean) -> Unit,
    onSelectSteerMode: (SteerMode) -> Unit,
    onSteerWheelValue: (Float) -> Unit,
    onToggleAutoDrs: (Boolean) -> Unit,
    onOpenGarage: () -> Unit,
    onCloseGarage: () -> Unit,
    onSelectVehicle: (VehicleType) -> Unit,
    onSelectPaint: (TruckPaint) -> Unit,
    onSelectBeam: (BeamTint) -> Unit,
    onSelectEngine: (EngineTune) -> Unit,
    onOpenRealMap: () -> Unit,
    onCloseRealMap: () -> Unit,
    onSearchPlace: (String) -> Unit,
    onSelectPlace: (PlaceSearchResult) -> Unit,
    onUseGps: () -> Unit,
    onExitRealMap: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        // Active gameplay HUD (Top telemetry + Bottom two-thumb controls)
        if (state.mode == GameMode.PLAYING) {
            TopTelemetryBar(
                state = state,
                onToggleBeam = onToggleBeam,
                onCycleCamera = onCycleCamera,
                onPause = onPause,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 10.dp)
            )

            // Compact PUBG-style live FPS & dynamic resolution pill + Open-World Radar Minimap
            Column(
                verticalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(start = 16.dp, top = 66.dp)
            ) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(GlassSurface.copy(alpha = 0.72f))
                        .border(1.dp, GlassBorder.copy(alpha = 0.4f), RoundedCornerShape(8.dp))
                        .padding(horizontal = 8.dp, vertical = 3.dp)
                ) {
                    val fpsColor = when {
                        state.fps >= 50 -> DhabaEmerald
                        state.fps >= 30 -> DhabaAmber
                        else -> DangerRed
                    }
                    Text(
                        text = "${state.fps} FPS • ${state.drsPct}% RES",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.sp),
                        color = fpsColor
                    )
                }
                if (state.worldMode == "REAL" && state.mapName.isNotEmpty()) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(GlassSurface.copy(alpha = 0.78f))
                            .border(1.dp, RainCyan.copy(alpha = 0.65f), RoundedCornerShape(8.dp))
                            .padding(horizontal = 8.dp, vertical = 2.dp)
                    ) {
                        Text(
                            text = if (state.mapBiome.isNotEmpty()) {
                                "MAP • ${state.mapName.uppercase()} • ${state.mapBiome.uppercase()}"
                            } else {
                                "MAP • ${state.mapName.uppercase()}"
                            },
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 8.sp, fontWeight = FontWeight.Bold),
                            color = RainCyan
                        )
                    }
                }
                OpenWorldMinimap(state = state)
            }

            // Crisp floating event toast banner (never blocks road sightline)
            AnimatedVisibility(
                visible = state.banner.isNotEmpty(),
                enter = fadeIn() + slideInVertically { -it / 2 },
                exit = fadeOut() + slideOutVertically { -it / 2 },
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 68.dp)
            ) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(GlassSurfaceStrong)
                        .border(1.dp, GlassAmberBorder, RoundedCornerShape(50))
                        .padding(horizontal = 18.dp, vertical = 7.dp)
                ) {
                    Text(
                        text = state.banner,
                        style = MaterialTheme.typography.labelMedium,
                        color = DhabaMarigold
                    )
                }
            }

            // Upcoming curve / pothole / barricade / Dhaba alert pill
            AnimatedVisibility(
                visible = state.hazard.isNotEmpty() && state.banner.isEmpty(),
                enter = fadeIn() + scaleIn(initialScale = 0.92f),
                exit = fadeOut(),
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 68.dp)
            ) {
                val isDhaba = state.hazard.startsWith("DHABA")
                val accent = if (isDhaba) DhabaEmerald else DhabaAmber
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(GlassSurfaceStrong)
                        .border(1.2.dp, accent.copy(alpha = 0.85f), RoundedCornerShape(50))
                        .padding(horizontal = 14.dp, vertical = 6.dp)
                ) {
                    Icon(
                        imageVector = if (isDhaba) Icons.Default.Restaurant else Icons.Default.Warning,
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(14.dp)
                    )
                    Text(
                        text = state.hazard,
                        style = MaterialTheme.typography.labelMedium,
                        color = accent
                    )
                }
            }

            // Bottom-Left: Steering controls (Buttons / Interactive Wheel / Tilt)
            when (state.steerMode) {
                SteerMode.BUTTONS -> {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.Bottom,
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .padding(start = 18.dp, bottom = 16.dp)
                    ) {
                        MultiTouchHoldButton(
                            testTag = "steer_left_button",
                            icon = Icons.AutoMirrored.Filled.KeyboardArrowLeft,
                            contentDescription = stringResource(R.string.steer_left),
                            sizeDp = 76,
                            accent = DhabaAmber,
                            onPressChanged = { onInput("left", it) }
                        )
                        MultiTouchHoldButton(
                            testTag = "steer_right_button",
                            icon = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                            contentDescription = stringResource(R.string.steer_right),
                            sizeDp = 76,
                            accent = DhabaAmber,
                            onPressChanged = { onInput("right", it) }
                        )
                    }
                }
                SteerMode.WHEEL -> {
                    VirtualSteeringWheel(
                        onSteerValue = onSteerWheelValue,
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .padding(start = 18.dp, bottom = 12.dp)
                    )
                }
                SteerMode.TILT -> {
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .padding(start = 20.dp, bottom = 24.dp)
                            .clip(RoundedCornerShape(50))
                            .background(GlassSurface)
                            .border(1.dp, GlassBorder, RoundedCornerShape(50))
                            .padding(horizontal = 14.dp, vertical = 8.dp)
                    ) {
                        Text(
                            text = "TILT STEER ACTIVE",
                            style = MaterialTheme.typography.labelSmall,
                            color = RainCyan
                        )
                    }
                }
            }

            // Bottom-Right: Horn button above tactile BRAKE / REV & GAS pedals
            Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(end = 18.dp, bottom = 16.dp)
            ) {
                MultiTouchHornButton(
                    onPressChanged = { onInput("horn", it) }
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.Bottom
                ) {
                    PedalHoldButton(
                        testTag = "brake_pedal",
                        label = "BRAKE",
                        subLabel = "REV",
                        accent = DangerRed,
                        widthDp = 68,
                        heightDp = 96,
                        onPressChanged = { onInput("brake", it) }
                    )
                    PedalHoldButton(
                        testTag = "gas_pedal",
                        label = "GAS",
                        subLabel = "GO",
                        accent = DhabaEmerald,
                        widthDp = 76,
                        heightDp = 112,
                        onPressChanged = { onInput("gas", it) }
                    )
                }
            }
        }

        // Live-animated Start Menu Overlay
        AnimatedVisibility(
            visible = state.mode == GameMode.MENU && !state.garageOpen && !state.mapModalOpen,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize()
        ) {
            StartMenuOverlay(
                state = state,
                onStart = onStart,
                onOpenGarage = onOpenGarage,
                onOpenRealMap = onOpenRealMap,
                onSelectWeather = onSelectWeather,
                onSelectQuality = onSelectQuality
            )
        }

        // Pause & Settings Glass Overlay
        AnimatedVisibility(
            visible = state.mode == GameMode.PAUSED && !state.garageOpen && !state.mapModalOpen,
            enter = fadeIn() + scaleIn(initialScale = 0.96f),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize()
        ) {
            PauseOverlay(
                state = state,
                onResume = onResume,
                onRestart = onRestart,
                onOpenGarage = onOpenGarage,
                onOpenRealMap = onOpenRealMap,
                onSelectQuality = onSelectQuality,
                onSelectWeather = onSelectWeather,
                onToggleSound = onToggleSound,
                onToggleHaptics = onToggleHaptics,
                onSelectSteerMode = onSelectSteerMode,
                onToggleAutoDrs = onToggleAutoDrs
            )
        }

        // Garage Customization Overlay
        AnimatedVisibility(
            visible = state.garageOpen && !state.mapModalOpen,
            enter = fadeIn() + scaleIn(initialScale = 0.95f),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize()
        ) {
            GarageOverlay(
                state = state,
                onSelectVehicle = onSelectVehicle,
                onSelectPaint = onSelectPaint,
                onSelectBeam = onSelectBeam,
                onSelectEngine = onSelectEngine,
                onClose = onCloseGarage
            )
        }

        // Real OpenStreetMap Picker Overlay
        AnimatedVisibility(
            visible = state.mapModalOpen,
            enter = fadeIn() + scaleIn(initialScale = 0.95f),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize()
        ) {
            RealMapOverlay(
                state = state,
                onSearch = onSearchPlace,
                onSelectPlace = onSelectPlace,
                onUseGps = onUseGps,
                onExitRealMap = onExitRealMap,
                onClose = onCloseRealMap
            )
        }

        // Game Over Overlay
        AnimatedVisibility(
            visible = state.mode == GameMode.GAMEOVER,
            enter = fadeIn() + scaleIn(initialScale = 0.95f),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize()
        ) {
            GameOverOverlay(
                state = state,
                onRestart = onRestart
            )
        }
    }
}

@Composable
private fun TopTelemetryBar(
    state: GameUiState,
    onToggleBeam: () -> Unit,
    onCycleCamera: () -> Unit,
    onPause: () -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.Top
    ) {
        // Top-Left: Speedometer + Gear + Next Dhaba beacon
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier
                .clip(RoundedCornerShape(16.dp))
                .background(GlassSurface)
                .border(1.dp, GlassBorder, RoundedCornerShape(16.dp))
                .padding(horizontal = 14.dp, vertical = 8.dp)
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = "${state.speedKmh}",
                            style = MaterialTheme.typography.displayMedium,
                            color = TextPrimary,
                            fontSize = 30.sp,
                            lineHeight = 30.sp
                        )
                        Text(
                            text = "KM/H",
                            style = MaterialTheme.typography.labelSmall,
                            color = TextSecondary,
                            modifier = Modifier.padding(bottom = 3.dp)
                        )
                    }

                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(DhabaAmber.copy(alpha = 0.2f))
                            .border(1.dp, DhabaAmber.copy(alpha = 0.7f), RoundedCornerShape(8.dp))
                            .padding(horizontal = 7.dp, vertical = 3.dp)
                    ) {
                        Text(
                            text = state.gear,
                            style = MaterialTheme.typography.labelMedium,
                            color = DhabaMarigold
                        )
                    }
                }
                // Live 6-speed Diesel RPM Strip
                Box(
                    modifier = Modifier
                        .width(106.dp)
                        .height(3.5.dp)
                        .clip(RoundedCornerShape(50))
                        .background(Color.White.copy(alpha = 0.12f))
                ) {
                    val rpmColor = when {
                        state.rpm >= 0.85f -> DangerRed
                        state.rpm >= 0.65f -> DhabaAmber
                        else -> DhabaEmerald
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .fillMaxWidth(state.rpm.coerceIn(0.05f, 1f))
                            .clip(RoundedCornerShape(50))
                            .background(rpmColor)
                    )
                }
            }

            // Divider
            Box(
                modifier = Modifier
                    .width(1.dp)
                    .height(26.dp)
                    .background(GlassBorder)
            )

            // Next Dhaba Distance & Trip
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Restaurant,
                        contentDescription = null,
                        tint = if (state.nextDhabaM < 120) DhabaEmerald else DhabaAmber,
                        modifier = Modifier.size(13.dp)
                    )
                    Text(
                        text = "${state.nextDhabaM}m",
                        style = MaterialTheme.typography.labelMedium,
                        color = if (state.nextDhabaM < 120) DhabaEmerald else DhabaMarigold
                    )
                }
                Text(
                    text = "${"%.2f".format(state.distKm)} KM • x${state.combo}",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextSecondary
                )
            }
        }

        // Top-Right: Fuel, Health, Headlight, Camera, Pause
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
                .clip(RoundedCornerShape(16.dp))
                .background(GlassSurface)
                .border(1.dp, GlassBorder, RoundedCornerShape(16.dp))
                .padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp)
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(5.dp), modifier = Modifier.width(86.dp)) {
                StatusMeter(
                    icon = Icons.Default.LocalGasStation,
                    value = state.fuel,
                    color = if (state.fuel < 22) DangerRed else DhabaAmber
                )
                StatusMeter(
                    icon = Icons.Default.Shield,
                    value = state.health,
                    color = when {
                        state.health < 28 -> DangerRed
                        state.health < 55 -> DhabaAmber
                        else -> DhabaEmerald
                    }
                )
            }

            IconButton(
                onClick = onToggleBeam,
                modifier = Modifier.testTag("beam_toggle_button")
            ) {
                Icon(
                    imageVector = Icons.Rounded.Highlight,
                    contentDescription = stringResource(R.string.beam_toggle),
                    tint = if (state.highBeam) DhabaMarigold else TextSecondary,
                    modifier = Modifier.size(22.dp)
                )
            }

            IconButton(
                onClick = onCycleCamera,
                modifier = Modifier.testTag("camera_toggle_button")
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        imageVector = Icons.Default.Videocam,
                        contentDescription = stringResource(R.string.camera_toggle),
                        tint = RainCyan,
                        modifier = Modifier.size(19.dp)
                    )
                    Text(
                        text = state.cameraLabel,
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 8.sp),
                        color = TextPrimary
                    )
                }
            }

            IconButton(
                onClick = onPause,
                modifier = Modifier.testTag("pause_button")
            ) {
                Icon(
                    imageVector = Icons.Default.Pause,
                    contentDescription = stringResource(R.string.pause_button),
                    tint = TextPrimary,
                    modifier = Modifier.size(22.dp)
                )
            }
        }
    }
}

@Composable
private fun StatusMeter(icon: ImageVector, value: Int, color: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = color,
            modifier = Modifier.size(12.dp)
        )
        Box(
            modifier = Modifier
                .weight(1f)
                .height(6.dp)
                .clip(RoundedCornerShape(50))
                .background(Color.White.copy(alpha = 0.14f))
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction = (value / 100f).coerceIn(0f, 1f))
                    .height(6.dp)
                    .clip(RoundedCornerShape(50))
                    .background(color)
            )
        }
    }
}

@Composable
private fun MultiTouchHoldButton(
    testTag: String,
    icon: ImageVector,
    contentDescription: String,
    sizeDp: Int,
    accent: Color,
    onPressChanged: (Boolean) -> Unit
) {
    var pressed by remember { mutableStateOf(false) }
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .testTag(testTag)
            .size(sizeDp.dp)
            .scale(if (pressed) 0.92f else 1f)
            .clip(CircleShape)
            .background(if (pressed) accent.copy(alpha = 0.34f) else GlassSurface)
            .border(
                width = if (pressed) 2.dp else 1.2.dp,
                color = if (pressed) accent else GlassBorder,
                shape = CircleShape
            )
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    pressed = true
                    onPressChanged(true)
                    waitForUpOrCancellation()
                    pressed = false
                    onPressChanged(false)
                }
            }
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = if (pressed) TextPrimary else TextPrimary.copy(alpha = 0.88f),
            modifier = Modifier.size(40.dp)
        )
    }
}

@Composable
private fun MultiTouchHornButton(onPressChanged: (Boolean) -> Unit) {
    var pressed by remember { mutableStateOf(false) }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier
            .testTag("horn_button")
            .height(48.dp)
            .scale(if (pressed) 0.93f else 1f)
            .clip(RoundedCornerShape(50))
            .background(if (pressed) DhabaAmber.copy(alpha = 0.45f) else GlassSurface)
            .border(1.2.dp, if (pressed) DhabaMarigold else GlassAmberBorder, RoundedCornerShape(50))
            .padding(horizontal = 16.dp)
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    pressed = true
                    onPressChanged(true)
                    waitForUpOrCancellation()
                    pressed = false
                    onPressChanged(false)
                }
            }
    ) {
        Icon(
            imageVector = Icons.Default.Campaign,
            contentDescription = stringResource(R.string.horn_button),
            tint = if (pressed) NightVoid else DhabaMarigold,
            modifier = Modifier.size(20.dp)
        )
        Text(
            text = "HORN",
            style = MaterialTheme.typography.labelLarge,
            color = if (pressed) NightVoid else DhabaMarigold
        )
    }
}

@Composable
private fun PedalHoldButton(
    testTag: String,
    label: String,
    subLabel: String,
    accent: Color,
    widthDp: Int,
    heightDp: Int,
    onPressChanged: (Boolean) -> Unit
) {
    var pressed by remember { mutableStateOf(false) }
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .testTag(testTag)
            .width(widthDp.dp)
            .height(heightDp.dp)
            .scale(if (pressed) 0.94f else 1f)
            .clip(RoundedCornerShape(18.dp))
            .background(
                if (pressed) accent.copy(alpha = 0.42f) else GlassSurface
            )
            .border(
                width = if (pressed) 2.dp else 1.2.dp,
                color = if (pressed) accent else accent.copy(alpha = 0.52f),
                shape = RoundedCornerShape(18.dp)
            )
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    pressed = true
                    onPressChanged(true)
                    waitForUpOrCancellation()
                    pressed = false
                    onPressChanged(false)
                }
            }
    ) {
        // Tactile rubber pedal ridges
        Column(verticalArrangement = Arrangement.spacedBy(5.dp), modifier = Modifier.padding(bottom = 10.dp)) {
            repeat(3) {
                Box(
                    modifier = Modifier
                        .width((widthDp - 26).dp)
                        .height(3.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(if (pressed) Color.White.copy(0.65f) else accent.copy(0.45f))
                )
            }
        }
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge,
            color = TextPrimary
        )
        Text(
            text = subLabel,
            style = MaterialTheme.typography.labelSmall,
            color = if (pressed) TextPrimary else TextSecondary
        )
    }
}

@Composable
private fun StartMenuOverlay(
    state: GameUiState,
    onStart: () -> Unit,
    onOpenGarage: () -> Unit,
    onOpenRealMap: () -> Unit,
    onSelectWeather: (WeatherMood) -> Unit,
    onSelectQuality: (GraphicsQuality) -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.horizontalGradient(
                    colors = listOf(
                        NightVoid.copy(alpha = 0.54f),
                        NightVoid.copy(alpha = 0.10f),
                        NightVoid.copy(alpha = 0.28f)
                    )
                )
            )
            .padding(horizontal = 28.dp, vertical = 22.dp)
    ) {
        // Left-aligned hero title block over live animated daytime open-world scene
        Column(
            verticalArrangement = Arrangement.Center,
            modifier = Modifier
                .align(Alignment.CenterStart)
                .widthIn(max = 420.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(DhabaAmber.copy(alpha = 0.18f))
                    .border(1.dp, GlassAmberBorder, RoundedCornerShape(50))
                    .padding(horizontal = 12.dp, vertical = 4.dp)
            ) {
                Icon(
                    imageVector = Icons.Default.DirectionsCar,
                    contentDescription = null,
                    tint = DhabaMarigold,
                    modifier = Modifier.size(14.dp)
                )
                Text(
                    text = "NH-44 • DAY RIDE",
                    style = MaterialTheme.typography.labelSmall,
                    color = DhabaMarigold
                )
            }

            Spacer(Modifier.height(10.dp))

            Text(
                text = "HIGHWAY\nDHABA 3D",
                style = MaterialTheme.typography.displayLarge,
                color = TextPrimary
            )

            Spacer(Modifier.height(6.dp))

            if (state.bestDistKm > 0f) {
                Text(
                    text = "BEST RUN  •  ${"%.2f".format(state.bestDistKm)} KM",
                    style = MaterialTheme.typography.labelMedium,
                    color = DhabaEmerald
                )
                Spacer(Modifier.height(14.dp))
            } else {
                Text(
                    text = "Open-world plains & highways. Drive anywhere, turn back anytime.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextSecondary
                )
                Spacer(Modifier.height(14.dp))
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Button(
                    onClick = onStart,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = DhabaAmber,
                        contentColor = NightVoid
                    ),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .testTag("play_button")
                        .height(54.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.PlayArrow,
                        contentDescription = null,
                        modifier = Modifier.size(24.dp)
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = stringResource(R.string.play_button),
                        style = MaterialTheme.typography.labelLarge.copy(fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    )
                }

                Button(
                    onClick = onOpenGarage,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = GlassSurfaceStrong,
                        contentColor = DhabaMarigold
                    ),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .testTag("menu_garage_button")
                        .height(54.dp)
                        .border(1.dp, GlassAmberBorder, RoundedCornerShape(14.dp))
                ) {
                    Icon(
                        imageVector = Icons.Default.Build,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = "GARAGE",
                        style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    )
                }
                Button(
                    onClick = onOpenRealMap,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = GlassSurfaceStrong,
                        contentColor = RainCyan
                    ),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .testTag("menu_real_map_button")
                        .height(54.dp)
                        .border(1.dp, RainCyan.copy(alpha = 0.7f), RoundedCornerShape(14.dp))
                ) {
                    Icon(
                        imageVector = Icons.Default.Public,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = "REAL MAP",
                        style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    )
                }
            }
        }

        // Top-right Coins badge on Menu
        CoinsBadge(
            coins = state.coins,
            modifier = Modifier.align(Alignment.TopEnd)
        )

        // Right-bottom quick mood & quality selector
        Column(
            horizontalAlignment = Alignment.End,
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.align(Alignment.BottomEnd)
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                WeatherMood.entries.forEach { mood ->
                    SelectableChip(
                        label = mood.label,
                        selected = state.weather == mood,
                        accent = RainCyan,
                        onClick = { onSelectWeather(mood) }
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                GraphicsQuality.entries.forEach { q ->
                    SelectableChip(
                        label = q.label,
                        selected = state.quality == q,
                        accent = DhabaAmber,
                        onClick = { onSelectQuality(q) }
                    )
                }
            }
        }
    }
}

@Composable
private fun PauseOverlay(
    state: GameUiState,
    onResume: () -> Unit,
    onRestart: () -> Unit,
    onOpenGarage: () -> Unit,
    onOpenRealMap: () -> Unit,
    onSelectQuality: (GraphicsQuality) -> Unit,
    onSelectWeather: (WeatherMood) -> Unit,
    onToggleSound: (Boolean) -> Unit,
    onToggleHaptics: (Boolean) -> Unit,
    onSelectSteerMode: (SteerMode) -> Unit,
    onToggleAutoDrs: (Boolean) -> Unit
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(NightVoid.copy(alpha = 0.62f))
            .padding(20.dp)
    ) {
        Surface(
            color = GlassSurfaceStrong,
            shape = RoundedCornerShape(22.dp),
            modifier = Modifier
                .widthIn(max = 580.dp)
                .fillMaxWidth()
                .border(1.dp, GlassBorder, RoundedCornerShape(22.dp))
        ) {
            Column(
                verticalArrangement = Arrangement.spacedBy(14.dp),
                modifier = Modifier.padding(horizontal = 24.dp, vertical = 20.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = stringResource(R.string.pause_title),
                        style = MaterialTheme.typography.headlineMedium,
                        color = DhabaMarigold
                    )
                    Text(
                        text = "${"%.2f".format(state.distKm)} KM  •  SCORE ${state.score}",
                        style = MaterialTheme.typography.labelMedium,
                        color = TextSecondary
                    )
                }

                // Settings grid in clean rows
                SettingRow(label = stringResource(R.string.label_graphics)) {
                    GraphicsQuality.entries.forEach { q ->
                        SelectableChip(q.label, state.quality == q, DhabaAmber) { onSelectQuality(q) }
                    }
                }
                SettingRow(label = stringResource(R.string.label_weather)) {
                    WeatherMood.entries.forEach { w ->
                        SelectableChip(w.label, state.weather == w, RainCyan) { onSelectWeather(w) }
                    }
                }
                SettingRow(label = "STEER") {
                    SteerMode.entries.forEach { sm ->
                        SelectableChip(
                            label = sm.label,
                            selected = state.steerMode == sm,
                            accent = RainCyan,
                            onClick = { onSelectSteerMode(sm) }
                        )
                    }
                }
                SettingRow(label = "OPTIONS") {
                    SelectableChip(
                        label = if (state.soundOn) "Audio" else "Muted",
                        selected = state.soundOn,
                        accent = DhabaEmerald,
                        icon = if (state.soundOn) Icons.Default.VolumeUp else Icons.Default.VolumeOff,
                        onClick = { onToggleSound(!state.soundOn) }
                    )
                    SelectableChip(
                        label = if (state.hapticsOn) "Vibrate" else "No Vib",
                        selected = state.hapticsOn,
                        accent = DhabaAmber,
                        icon = Icons.Default.Vibration,
                        onClick = { onToggleHaptics(!state.hapticsOn) }
                    )
                    SelectableChip(
                        label = if (state.autoDrs) "Auto DRS" else "Fixed Res",
                        selected = state.autoDrs,
                        accent = DhabaEmerald,
                        onClick = { onToggleAutoDrs(!state.autoDrs) }
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Button(
                        onClick = onOpenRealMap,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color.White.copy(alpha = 0.10f),
                            contentColor = RainCyan
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .testTag("pause_real_map_button")
                            .height(48.dp)
                            .border(1.dp, RainCyan.copy(alpha = 0.55f), RoundedCornerShape(12.dp))
                    ) {
                        Icon(Icons.Default.Public, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("MAP", style = MaterialTheme.typography.labelLarge)
                    }
                    Button(
                        onClick = onOpenGarage,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color.White.copy(alpha = 0.10f),
                            contentColor = DhabaMarigold
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .testTag("pause_garage_button")
                            .height(48.dp)
                            .border(1.dp, GlassAmberBorder, RoundedCornerShape(12.dp))
                    ) {
                        Icon(Icons.Default.Build, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("GARAGE", style = MaterialTheme.typography.labelLarge)
                    }
                    Button(
                        onClick = onRestart,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color.White.copy(alpha = 0.12f),
                            contentColor = TextPrimary
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .testTag("restart_button")
                            .height(48.dp)
                    ) {
                        Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(stringResource(R.string.restart_button), style = MaterialTheme.typography.labelLarge)
                    }
                    Button(
                        onClick = onResume,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = DhabaAmber,
                            contentColor = NightVoid
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .testTag("resume_button")
                            .height(48.dp)
                    ) {
                        Icon(Icons.Default.PlayArrow, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(stringResource(R.string.resume_button), style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingRow(label: String, content: @Composable () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = TextSecondary,
            modifier = Modifier.width(86.dp)
        )
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.horizontalScroll(rememberScrollState())
        ) {
            content()
        }
    }
}

@Composable
private fun SelectableChip(
    label: String,
    selected: Boolean,
    accent: Color,
    icon: ImageVector? = null,
    onClick: () -> Unit
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .height(48.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .background(if (selected) accent.copy(alpha = 0.24f) else Color.White.copy(alpha = 0.06f))
            .border(1.dp, if (selected) accent else GlassBorder, RoundedCornerShape(10.dp))
            .padding(horizontal = 12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (icon != null) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = if (selected) accent else TextSecondary,
                    modifier = Modifier.size(14.dp)
                )
            }
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = if (selected) TextPrimary else TextSecondary
            )
        }
    }
}

@Composable
private fun GameOverOverlay(state: GameUiState, onRestart: () -> Unit) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(NightVoid.copy(alpha = 0.72f))
            .padding(20.dp)
    ) {
        Surface(
            color = GlassSurfaceStrong,
            shape = RoundedCornerShape(22.dp),
            modifier = Modifier
                .widthIn(max = 500.dp)
                .fillMaxWidth()
                .border(1.2.dp, DangerRed.copy(alpha = 0.65f), RoundedCornerShape(22.dp))
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp),
                modifier = Modifier.padding(horizontal = 28.dp, vertical = 22.dp)
            ) {
                Text(
                    text = state.gameOverReason.ifEmpty { "RUN ENDED" },
                    style = MaterialTheme.typography.displayMedium,
                    color = DangerRed
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    StatColumn("DISTANCE", "${"%.2f".format(state.distKm)} KM", TextPrimary)
                    StatColumn("DHABAS", "${state.dhabasVisited}", DhabaAmber)
                    StatColumn("COINS", "${state.coins}", DhabaMarigold)
                    StatColumn("BEST", "${"%.2f".format(state.bestDistKm)} KM", DhabaEmerald)
                }

                Button(
                    onClick = onRestart,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = DhabaAmber,
                        contentColor = NightVoid
                    ),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .testTag("drive_again_button")
                        .height(52.dp)
                        .fillMaxWidth(0.75f)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = stringResource(R.string.drive_again_button),
                        style = MaterialTheme.typography.labelLarge.copy(fontSize = 15.sp)
                    )
                }
            }
        }
    }
}

@Composable
private fun StatColumn(label: String, value: String, valueColor: Color) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(text = label, style = MaterialTheme.typography.labelSmall, color = TextSecondary)
        Text(text = value, style = MaterialTheme.typography.titleMedium, color = valueColor)
    }
}
