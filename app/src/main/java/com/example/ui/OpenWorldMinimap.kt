package com.example.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.GameUiState
import com.example.ui.theme.DhabaAmber
import com.example.ui.theme.DhabaEmerald
import com.example.ui.theme.DhabaMarigold
import com.example.ui.theme.GlassBorder
import com.example.ui.theme.NightVoid
import com.example.ui.theme.RainCyan
import kotlin.math.cos
import kotlin.math.round
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Circular heading-up Open-World Radar Minimap showing the endless N-S / E-W highway grid,
 * Dhabas (amber), Petrol Pumps (emerald), nearby traffic, and cardinal compass heading.
 */
@Composable
fun OpenWorldMinimap(state: GameUiState, modifier: Modifier = Modifier) {
    val rangeM = 280f
    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .size(96.dp)
            .clip(CircleShape)
            .background(Color(0xB808101A))
            .border(1.2.dp, if (state.onRoad) GlassBorder else DhabaAmber.copy(alpha = 0.78f), CircleShape)
    ) {
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .padding(5.dp)
        ) {
            val r = size.minDimension * 0.5f
            val cx = size.width * 0.5f
            val cy = size.height * 0.5f
            val scale = r / rangeM
            val rad = Math.toRadians(state.headingDeg.toDouble())
            val cosH = cos(rad).toFloat()
            val sinH = sin(rad).toFloat()

            fun toRadar(dx: Float, dz: Float): Offset {
                // World dx=+East, dz=+South; rotate into heading-up screen space
                val rx = (dx * cosH + dz * sinH) * scale
                val ry = (-dx * sinH + dz * cosH) * scale
                return Offset(cx + rx, cy + ry)
            }

            // Subtle radar distance ring
            drawCircle(
                color = Color.White.copy(alpha = 0.08f),
                radius = r * 0.55f,
                center = Offset(cx, cy),
                style = Stroke(width = 1.dp.toPx())
            )

            // Draw real OSM road segments in REAL mode, or infinite grid lines in OPEN mode
            if (state.worldMode == "REAL" && state.radarRoads.isNotEmpty()) {
                for (seg in state.radarRoads) {
                    val p1 = toRadar(seg.ax, seg.az)
                    val p2 = toRadar(seg.bx, seg.bz)
                    val col = when (seg.tier) {
                        3 -> Color(0xDDFFA640)
                        2 -> Color(0xCCE0ECF8)
                        else -> Color(0x9988A0BA)
                    }
                    val sw = when (seg.tier) {
                        3 -> 3.6.dp.toPx()
                        2 -> 2.4.dp.toPx()
                        else -> 1.5.dp.toPx()
                    }
                    drawLine(col, p1, p2, strokeWidth = sw)
                }
            } else {
                val step = state.gridStep
                val gx0 = round(state.px / step) * step
                val gz0 = round(state.pz / step) * step
                for (k in -1..1) {
                    val roadX = gx0 + k * step - state.px
                    val p1 = toRadar(roadX, -rangeM * 1.4f)
                    val p2 = toRadar(roadX, rangeM * 1.4f)
                    drawLine(Color(0x99647A96), p1, p2, strokeWidth = 3.2.dp.toPx())

                    val roadZ = gz0 + k * step - state.pz
                    val q1 = toRadar(-rangeM * 1.4f, roadZ)
                    val q2 = toRadar(rangeM * 1.4f, roadZ)
                    drawLine(Color(0x99647A96), q1, q2, strokeWidth = 3.2.dp.toPx())
                }
            }

            // Nearby traffic dots
            for (v in state.vehs) {
                val pt = toRadar(v.dx, v.dz)
                val dSq = (pt.x - cx) * (pt.x - cx) + (pt.y - cy) * (pt.y - cy)
                if (dSq <= (r - 4f) * (r - 4f)) {
                    drawCircle(
                        color = if (v.kind == "T") Color(0xFFFF7A66) else Color(0xCCE8F2FF),
                        radius = if (v.kind == "T") 2.6.dp.toPx() else 2.0.dp.toPx(),
                        center = pt
                    )
                }
            }

            // Nearby Dhaba (amber) & Petrol Pump (emerald) beacons pinned cleanly to rim if distant
            for (p in state.pois) {
                val pt = toRadar(p.dx, p.dz)
                val distSq = (pt.x - cx) * (pt.x - cx) + (pt.y - cy) * (pt.y - cy)
                val clamped = if (distSq > (r - 6f) * (r - 6f)) {
                    val d = sqrt(distSq)
                    Offset(cx + (pt.x - cx) / d * (r - 7f), cy + (pt.y - cy) / d * (r - 7f))
                } else pt
                val col = if (p.kind == "d") DhabaMarigold else DhabaEmerald
                drawCircle(color = col.copy(alpha = 0.35f), radius = 5.4.dp.toPx(), center = clamped)
                drawCircle(color = col, radius = 3.0.dp.toPx(), center = clamped)
            }

            // Locked-center player truck arrow pointing straight UP
            val arrow = Path().apply {
                moveTo(cx, cy - 6.dp.toPx())
                lineTo(cx + 4.5.dp.toPx(), cy + 5.dp.toPx())
                lineTo(cx, cy + 2.5.dp.toPx())
                lineTo(cx - 4.5.dp.toPx(), cy + 5.dp.toPx())
                close()
            }
            drawPath(arrow, color = RainCyan)
        }

        // Cardinal compass chip pinned at top rim
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 2.dp)
                .clip(RoundedCornerShape(50))
                .background(NightVoid.copy(alpha = 0.85f))
                .padding(horizontal = 5.dp, vertical = 1.dp)
        ) {
            Text(
                text = state.compass,
                style = MaterialTheme.typography.labelSmall.copy(fontSize = 8.sp, fontWeight = FontWeight.Bold),
                color = DhabaMarigold
            )
        }

        // Live surface / drift status pill at bottom rim
        val isDrifting = state.slip > 0.36f
        val statusText = when {
            isDrifting -> "DRIFT"
            state.surface.isNotEmpty() -> state.surface
            state.onRoad -> "ROAD"
            else -> "OFF-ROAD"
        }
        val statusColor = when {
            isDrifting -> DhabaMarigold
            state.surface == "WET" -> RainCyan
            state.surface == "MUD" -> DhabaAmber
            state.onRoad -> DhabaEmerald
            else -> DhabaAmber
        }
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 2.dp)
                .clip(RoundedCornerShape(50))
                .background(NightVoid.copy(alpha = 0.86f))
                .padding(horizontal = 5.dp, vertical = 1.dp)
        ) {
            Text(
                text = statusText,
                style = MaterialTheme.typography.labelSmall.copy(fontSize = 7.sp, fontWeight = FontWeight.Bold),
                color = statusColor
            )
        }
    }
}
