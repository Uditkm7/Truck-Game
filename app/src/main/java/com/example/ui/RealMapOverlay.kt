package com.example.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.GameUiState
import com.example.PlaceSearchResult
import com.example.ui.theme.DangerRed
import com.example.ui.theme.DhabaAmber
import com.example.ui.theme.DhabaEmerald
import com.example.ui.theme.DhabaMarigold
import com.example.ui.theme.GlassAmberBorder
import com.example.ui.theme.GlassBorder
import com.example.ui.theme.GlassSurfaceStrong
import com.example.ui.theme.NightVoid
import com.example.ui.theme.RainCyan
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary

private val QUICK_INDIA_SPOTS = listOf(
    PlaceSearchResult("Jaipur", "Rajasthan, India", 26.9124, 75.7873),
    PlaceSearchResult("Manali", "Himachal Pradesh, India", 32.2432, 77.1892),
    PlaceSearchResult("India Gate", "New Delhi, India", 28.6129, 77.2295),
    PlaceSearchResult("Marine Drive", "Mumbai, India", 18.9432, 72.8235),
    PlaceSearchResult("Panaji", "Goa, India", 15.4909, 73.8278)
)

@Composable
fun RealMapOverlay(
    state: GameUiState,
    onSearch: (String) -> Unit,
    onSelectPlace: (PlaceSearchResult) -> Unit,
    onUseGps: () -> Unit,
    onExitRealMap: () -> Unit,
    onClose: () -> Unit
) {
    var query by rememberSaveable { mutableStateOf("") }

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
                .widthIn(max = 650.dp)
                .fillMaxWidth()
                .border(1.dp, GlassBorder, RoundedCornerShape(22.dp))
        ) {
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier
                    .padding(horizontal = 20.dp, vertical = 14.dp)
                    .verticalScroll(rememberScrollState())
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Public,
                            contentDescription = null,
                            tint = RainCyan,
                            modifier = Modifier.size(20.dp)
                        )
                        Column {
                            Text(
                                text = "REAL MAP MODE",
                                style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                                color = DhabaMarigold
                            )
                            Text(
                                text = "Live OpenStreetMap roads, buildings, pumps & elevation",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary
                            )
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        if (state.worldMode == "REAL") {
                            Button(
                                onClick = onExitRealMap,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Color.White.copy(alpha = 0.12f),
                                    contentColor = TextPrimary
                                ),
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier
                                    .testTag("exit_real_map_button")
                                    .height(48.dp)
                            ) {
                                Text("OPEN WORLD", style = MaterialTheme.typography.labelSmall)
                            }
                        }
                        IconButton(
                            onClick = onClose,
                            modifier = Modifier.testTag("close_real_map_button")
                        ) {
                            Icon(
                                imageVector = Icons.Default.Close,
                                contentDescription = "Close map picker",
                                tint = TextPrimary
                            )
                        }
                    }
                }

                // Search bar + GPS button
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { query = it },
                        singleLine = true,
                        placeholder = {
                            Text("Search city, village, highway...", color = TextSecondary.copy(alpha = 0.7f), fontSize = 13.sp)
                        },
                        leadingIcon = {
                            Icon(Icons.Default.Search, contentDescription = null, tint = RainCyan)
                        },
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = {
                            if (query.trim().length >= 2) onSearch(query.trim())
                        }),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = TextPrimary,
                            unfocusedTextColor = TextPrimary,
                            focusedBorderColor = RainCyan,
                            unfocusedBorderColor = GlassBorder,
                            cursorColor = DhabaAmber
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .weight(1f)
                            .testTag("map_search_input")
                    )

                    Button(
                        onClick = { if (query.trim().length >= 2) onSearch(query.trim()) },
                        enabled = !state.mapSearching && !state.mapLoading,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = RainCyan,
                            contentColor = NightVoid
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .height(52.dp)
                            .testTag("map_search_button")
                    ) {
                        if (state.mapSearching) {
                            CircularProgressIndicator(
                                color = NightVoid,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp)
                            )
                        } else {
                            Text("GO", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold))
                        }
                    }

                    Button(
                        onClick = onUseGps,
                        enabled = !state.mapLoading,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = DhabaEmerald,
                            contentColor = NightVoid
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .height(52.dp)
                            .testTag("map_gps_button")
                    ) {
                        Icon(
                            imageVector = Icons.Default.MyLocation,
                            contentDescription = "Use my GPS location",
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(Modifier.width(4.dp))
                        Text("GPS", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold))
                    }
                }

                // Quick one-tap real locations in India
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                ) {
                    Text(
                        text = "QUICK:",
                        style = MaterialTheme.typography.labelSmall,
                        color = TextSecondary
                    )
                    QUICK_INDIA_SPOTS.forEach { spot ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(Color.White.copy(alpha = 0.08f))
                                .border(1.dp, GlassAmberBorder.copy(alpha = 0.5f), RoundedCornerShape(10.dp))
                                .clickable(enabled = !state.mapLoading) { onSelectPlace(spot) }
                                .padding(horizontal = 12.dp, vertical = 12.dp)
                                .testTag("quick_spot_${spot.name.lowercase().replace(" ", "_")}")
                        ) {
                            Icon(Icons.Default.Map, contentDescription = null, tint = DhabaMarigold, modifier = Modifier.size(14.dp))
                            Text(
                                text = spot.name,
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary
                            )
                        }
                    }
                }

                // Status / Loading / Error banner
                if (state.mapLoading) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(RainCyan.copy(alpha = 0.14f))
                            .border(1.dp, RainCyan.copy(alpha = 0.45f), RoundedCornerShape(12.dp))
                            .padding(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        CircularProgressIndicator(color = RainCyan, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                        Text(
                            text = state.mapStatus.ifEmpty { "Downloading real roads, buildings & elevation..." },
                            style = MaterialTheme.typography.bodySmall,
                            color = TextPrimary
                        )
                    }
                } else if (state.mapError.isNotEmpty()) {
                    Text(
                        text = state.mapError,
                        style = MaterialTheme.typography.bodySmall,
                        color = DangerRed,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(DangerRed.copy(alpha = 0.14f))
                            .padding(horizontal = 12.dp, vertical = 8.dp)
                    )
                }

                // Search results list
                if (state.mapResults.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        state.mapResults.forEach { res ->
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(Color.White.copy(alpha = 0.06f))
                                    .border(1.dp, GlassBorder.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
                                    .clickable(enabled = !state.mapLoading) { onSelectPlace(res) }
                                    .padding(horizontal = 14.dp, vertical = 12.dp)
                            ) {
                                Icon(Icons.Default.Place, contentDescription = null, tint = DhabaAmber, modifier = Modifier.size(18.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = res.name,
                                        style = MaterialTheme.typography.labelLarge,
                                        color = TextPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    if (res.subtitle.isNotEmpty()) {
                                        Text(
                                            text = res.subtitle,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = TextSecondary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                                Text(
                                    text = "LOAD",
                                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                                    color = DhabaEmerald
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
