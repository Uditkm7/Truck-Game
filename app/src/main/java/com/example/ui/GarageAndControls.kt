package com.example.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Paid
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.BeamTint
import com.example.EngineTune
import com.example.GameUiState
import com.example.TruckPaint
import com.example.VehicleType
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
import kotlin.math.atan2

/**
 * Interactive touch steering wheel (returns smoothly to center on release).
 * Emits continuous values in [-1f, 1f] to the WebGL truck engine.
 */
@Composable
fun VirtualSteeringWheel(
    onSteerValue: (Float) -> Unit,
    modifier: Modifier = Modifier
) {
    var rawAngleDeg by remember { mutableFloatStateOf(0f) }
    var dragging by remember { mutableStateOf(false) }
    val visualAngle by animateFloatAsState(
        targetValue = rawAngleDeg,
        animationSpec = if (dragging) spring(stiffness = 1400f) else spring(dampingRatio = 0.65f, stiffness = 360f),
        label = "wheel_rotation"
    )

    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .testTag("virtual_steering_wheel")
            .size(138.dp)
            .clip(CircleShape)
            .background(GlassSurface.copy(alpha = if (dragging) 0.72f else 0.45f))
            .border(1.2.dp, if (dragging) DhabaAmber else GlassBorder, CircleShape)
            .pointerInput(Unit) {
                val center = Offset(size.width * 0.5f, size.height * 0.5f)
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    dragging = true
                    var lastTouchDeg = Math.toDegrees(
                        atan2(
                            (down.position.y - center.y).toDouble(),
                            (down.position.x - center.x).toDouble()
                        )
                    ).toFloat()
                    var currentWheel = rawAngleDeg

                    while (true) {
                        val event = awaitPointerEvent()
                        val ptr = event.changes.firstOrNull { it.id == down.id } ?: break
                        if (!ptr.pressed) {
                            break
                        }
                        val nextDeg = Math.toDegrees(
                            atan2(
                                (ptr.position.y - center.y).toDouble(),
                                (ptr.position.x - center.x).toDouble()
                            )
                        ).toFloat()
                        var delta = nextDeg - lastTouchDeg
                        if (delta > 180f) delta -= 360f
                        if (delta < -180f) delta += 360f
                        lastTouchDeg = nextDeg
                        currentWheel = (currentWheel + delta * 1.15f).coerceIn(-115f, 115f)
                        rawAngleDeg = currentWheel
                        onSteerValue((currentWheel / 115f).coerceIn(-1f, 1f))
                        ptr.consume()
                    }
                    dragging = false
                    rawAngleDeg = 0f
                    onSteerValue(0f)
                }
            }
    ) {
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .padding(12.dp)
                .rotate(visualAngle)
        ) {
            val r = size.minDimension * 0.44f
            val c = Offset(size.width * 0.5f, size.height * 0.5f)

            // Outer rubber rim
            drawCircle(
                color = Color(0xFF141B25),
                radius = r,
                center = c,
                style = Stroke(width = 16.dp.toPx())
            )
            // Subtle highlight edge
            drawCircle(
                color = if (dragging) DhabaAmber.copy(alpha = 0.85f) else Color.White.copy(alpha = 0.25f),
                radius = r,
                center = c,
                style = Stroke(width = 2.dp.toPx())
            )
            // Top center alignment stripe
            drawLine(
                color = DhabaMarigold,
                start = Offset(c.x, c.y - r - 6.dp.toPx()),
                end = Offset(c.x, c.y - r + 6.dp.toPx()),
                strokeWidth = 4.dp.toPx(),
                cap = StrokeCap.Round
            )
            // Three truck wheel spokes
            drawLine(
                color = Color(0xFF283344),
                start = Offset(c.x - r * 0.9f, c.y + 6.dp.toPx()),
                end = Offset(c.x - 14.dp.toPx(), c.y + 2.dp.toPx()),
                strokeWidth = 10.dp.toPx(),
                cap = StrokeCap.Round
            )
            drawLine(
                color = Color(0xFF283344),
                start = Offset(c.x + r * 0.9f, c.y + 6.dp.toPx()),
                end = Offset(c.x + 14.dp.toPx(), c.y + 2.dp.toPx()),
                strokeWidth = 10.dp.toPx(),
                cap = StrokeCap.Round
            )
            drawLine(
                color = Color(0xFF283344),
                start = Offset(c.x, c.y + 12.dp.toPx()),
                end = Offset(c.x, c.y + r * 0.92f),
                strokeWidth = 11.dp.toPx(),
                cap = StrokeCap.Round
            )
            // Center horn hub
            drawCircle(color = Color(0xFF0E1520), radius = 17.dp.toPx(), center = c)
            drawCircle(color = DhabaAmber, radius = 17.dp.toPx(), center = c, style = Stroke(width = 2.dp.toPx()))
            drawCircle(color = DhabaMarigold, radius = 5.dp.toPx(), center = c)
        }
    }
}

@Composable
fun GarageOverlay(
    state: GameUiState,
    onSelectVehicle: (VehicleType) -> Unit,
    onSelectPaint: (TruckPaint) -> Unit,
    onSelectBeam: (BeamTint) -> Unit,
    onSelectEngine: (EngineTune) -> Unit,
    onClose: () -> Unit
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(NightVoid.copy(alpha = 0.72f))
            .padding(16.dp)
    ) {
        Surface(
            color = GlassSurfaceStrong,
            shape = RoundedCornerShape(22.dp),
            modifier = Modifier
                .widthIn(max = 640.dp)
                .fillMaxWidth()
                .border(1.dp, GlassAmberBorder, RoundedCornerShape(22.dp))
        ) {
            Column(
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.padding(horizontal = 22.dp, vertical = 16.dp)
            ) {
                // Header with Title, Live Coins Balance & Close
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(
                            imageVector = Icons.Default.Build,
                            contentDescription = null,
                            tint = DhabaAmber,
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = "GARAGE",
                            style = MaterialTheme.typography.headlineMedium,
                            color = DhabaMarigold
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        CoinsBadge(coins = state.coins)
                        IconButton(
                            onClick = onClose,
                            modifier = Modifier.testTag("garage_close_button")
                        ) {
                            Icon(
                                imageVector = Icons.Default.Close,
                                contentDescription = "Close garage",
                                tint = TextPrimary
                            )
                        }
                    }
                }

                // Vehicle Type Switcher (Bike + Rider / Highway Truck)
                GarageSectionRow(label = "VEHICLE") {
                    VehicleType.entries.forEach { v ->
                        val equipped = state.vehicle == v
                        GarageItemCard(
                            label = v.label,
                            price = 0,
                            unlocked = true,
                            equipped = equipped,
                            canAfford = true,
                            swatchColor = if (equipped) DhabaMarigold else RainCyan,
                            onClick = { onSelectVehicle(v) }
                        )
                    }
                }

                // Body / Tank Paint Swatches
                GarageSectionRow(label = "BODY PAINT") {
                    TruckPaint.entries.forEach { paint ->
                        val unlocked = state.unlockedIds.contains("paint:${paint.key}")
                        val equipped = state.paint == paint
                        GarageItemCard(
                            label = paint.label.substringBefore(" "),
                            price = paint.price,
                            unlocked = unlocked,
                            equipped = equipped,
                            canAfford = state.coins >= paint.price,
                            swatchColor = paint.swatch,
                            onClick = { onSelectPaint(paint) }
                        )
                    }
                }

                // Headlight Beam Tints
                GarageSectionRow(label = "HEADLIGHTS") {
                    BeamTint.entries.forEach { beam ->
                        val unlocked = state.unlockedIds.contains("beam:${beam.key}")
                        val equipped = state.beamTint == beam
                        GarageItemCard(
                            label = beam.label,
                            price = beam.price,
                            unlocked = unlocked,
                            equipped = equipped,
                            canAfford = state.coins >= beam.price,
                            swatchColor = beam.swatch,
                            onClick = { onSelectBeam(beam) }
                        )
                    }
                }

                // Engine Tunes
                GarageSectionRow(label = "ENGINE") {
                    EngineTune.entries.forEach { tune ->
                        val unlocked = state.unlockedIds.contains("engine:${tune.key}")
                        val equipped = state.engine == tune
                        GarageItemCard(
                            label = "${tune.label} (${tune.badge})",
                            price = tune.price,
                            unlocked = unlocked,
                            equipped = equipped,
                            canAfford = state.coins >= tune.price,
                            swatchColor = if (equipped) DhabaEmerald else RainCyan,
                            onClick = { onSelectEngine(tune) }
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun CoinsBadge(coins: Int, modifier: Modifier = Modifier) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        modifier = modifier
            .clip(RoundedCornerShape(50))
            .background(DhabaAmber.copy(alpha = 0.16f))
            .border(1.dp, GlassAmberBorder, RoundedCornerShape(50))
            .padding(horizontal = 12.dp, vertical = 6.dp)
    ) {
        Icon(
            imageVector = Icons.Default.Paid,
            contentDescription = null,
            tint = DhabaMarigold,
            modifier = Modifier.size(16.dp)
        )
        Text(
            text = "$coins",
            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
            color = DhabaMarigold
        )
    }
}

@Composable
private fun GarageSectionRow(label: String, content: @Composable () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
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
            modifier = Modifier
                .weight(1f)
                .horizontalScroll(rememberScrollState())
        ) {
            content()
        }
    }
}

@Composable
private fun GarageItemCard(
    label: String,
    price: Int,
    unlocked: Boolean,
    equipped: Boolean,
    canAfford: Boolean,
    swatchColor: Color,
    onClick: () -> Unit
) {
    val borderColor = when {
        equipped -> DhabaEmerald
        unlocked -> GlassBorder
        canAfford -> DhabaAmber.copy(alpha = 0.72f)
        else -> Color.White.copy(alpha = 0.12f)
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(7.dp),
        modifier = Modifier
            .height(50.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (equipped) DhabaEmerald.copy(alpha = 0.20f) else Color.White.copy(alpha = 0.06f))
            .border(if (equipped) 1.5.dp else 1.dp, borderColor, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 11.dp)
    ) {
        Box(
            modifier = Modifier
                .size(16.dp)
                .clip(CircleShape)
                .background(swatchColor)
                .border(1.dp, Color.White.copy(alpha = 0.4f), CircleShape)
        )
        Column(verticalArrangement = Arrangement.Center) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                color = if (equipped || unlocked) TextPrimary else TextSecondary
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                when {
                    equipped -> {
                        Icon(Icons.Default.Check, contentDescription = null, tint = DhabaEmerald, modifier = Modifier.size(11.dp))
                        Text("ON", style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.sp), color = DhabaEmerald)
                    }
                    unlocked -> {
                        Text("OWNED", style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.sp), color = TextSecondary)
                    }
                    else -> {
                        Icon(
                            Icons.Default.Lock,
                            contentDescription = null,
                            tint = if (canAfford) DhabaMarigold else TextSecondary,
                            modifier = Modifier.size(10.dp)
                        )
                        Text(
                            "$price",
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.sp),
                            color = if (canAfford) DhabaMarigold else TextSecondary
                        )
                    }
                }
            }
        }
    }
}
