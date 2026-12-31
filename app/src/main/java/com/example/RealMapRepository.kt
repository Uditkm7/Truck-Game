package com.example

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

data class PlaceSearchResult(
    val name: String,
    val subtitle: String,
    val lat: Double,
    val lon: Double
)

data class RealMapBundle(
    val placeName: String,
    val lat: Double,
    val lon: Double,
    val roadCount: Int,
    val buildingCount: Int,
    val poiCount: Int,
    val minElevM: Int,
    val maxElevM: Int,
    val payloadJson: String
)

/**
 * Fetches real-world roads, building footprints, landuse zones, fuel/dhaba POIs,
 * and terrain elevation grids from free public APIs (OpenStreetMap Nominatim/Overpass
 * + Open-Meteo Elevation). No API key or paid billing required.
 */
object RealMapRepository {

    private const val USER_AGENT = "HighwayDhaba3D/1.0 (Android Driving Game)"
    private const val RADIUS_M = 620.0
    private const val ELEV_GRID = 9 // 9x9 real terrain elevation samples covering ~1.28 km x 1.28 km
    private const val HALF_SPAN_M = 640.0
    // WGS84 ellipsoid constants for exact local tangent-plane (ENU) projection
    private const val WGS84_A = 6378137.0
    private const val WGS84_E2 = 0.00669437999014

    private val OVERPASS_ENDPOINTS = listOf(
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter"
    )

    suspend fun searchPlaces(rawQuery: String): Result<List<PlaceSearchResult>> =
        withContext(Dispatchers.IO) {
            runCatching {
                val query = rawQuery.trim()
                if (query.length < 2) throw IllegalArgumentException("Enter at least 2 characters")
                val encoded = URLEncoder.encode(query, "UTF-8")
                val urlStr = "https://nominatim.openstreetmap.org/search?q=$encoded&format=json&limit=5&addressdetails=0"
                val text = httpGet(urlStr, timeoutMs = 12000)
                val arr = JSONArray(text)
                val out = ArrayList<PlaceSearchResult>(arr.length())
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val disp = o.optString("display_name", "").ifBlank { query }
                    val parts = disp.split(",").map { it.trim() }.filter { it.isNotEmpty() }
                    val shortName = parts.firstOrNull() ?: query
                    val sub = parts.drop(1).take(3).joinToString(", ")
                    val lat = o.optString("lat").toDoubleOrNull() ?: continue
                    val lon = o.optString("lon").toDoubleOrNull() ?: continue
                    out.add(PlaceSearchResult(shortName, sub, lat, lon))
                }
                out
            }
        }

    suspend fun fetchMapArea(
        placeName: String,
        lat: Double,
        lon: Double
    ): Result<RealMapBundle> = withContext(Dispatchers.IO) {
        runCatching {
            val overpassQuery = """
                [out:json][timeout:18];
                (
                  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|track|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)${'$'}"](around:${RADIUS_M.toInt()},$lat,$lon);
                  way["building"](around:${(RADIUS_M * 0.85).toInt()},$lat,$lon);
                  way["natural"~"^(water|wood)${'$'}"](around:${RADIUS_M.toInt()},$lat,$lon);
                  way["landuse"~"^(forest|grass|meadow|farmland|orchard|park|village_green)${'$'}"](around:${RADIUS_M.toInt()},$lat,$lon);
                  node["amenity"~"^(fuel|restaurant|cafe|fast_food)${'$'}"](around:${RADIUS_M.toInt()},$lat,$lon);
                );
                out geom;
            """.trimIndent()

            val osmText = fetchOverpassWithFallback(overpassQuery)
            val osmRoot = JSONObject(osmText)
            val elements = osmRoot.optJSONArray("elements") ?: JSONArray()

            // Exact WGS84 ellipsoid -> Local ENU tangent-plane projection (+X = East, -Z = North)
            val phi0 = lat * PI / 180.0
            val sinPhi = sin(phi0)
            val cosPhi = cos(phi0).coerceAtLeast(0.15)
            val oneMinusE2Sin2 = 1.0 - WGS84_E2 * sinPhi * sinPhi
            val rN = WGS84_A / sqrt(oneMinusE2Sin2)
            val rM = WGS84_A * (1.0 - WGS84_E2) / oneMinusE2Sin2.pow(1.5)
            val degToRad = PI / 180.0
            fun toLocalX(pLon: Double): Double = (pLon - lon) * degToRad * rN * cosPhi
            fun toLocalZ(pLat: Double): Double = -(pLat - lat) * degToRad * rM

            val roadsJson = JSONArray()
            val buildingsJson = JSONArray()
            val areasJson = JSONArray()
            val poisJson = JSONArray()

            var roadCount = 0
            var buildingCount = 0
            var poiCount = 0

            for (i in 0 until elements.length()) {
                val el = elements.optJSONObject(i) ?: continue
                val type = el.optString("type")
                val tags = el.optJSONObject("tags") ?: continue

                if (type == "node") {
                    if (poiCount >= 36) continue
                    val amenity = tags.optString("amenity")
                    if (amenity.isEmpty()) continue
                    val pLat = el.optDouble("lat", Double.NaN)
                    val pLon = el.optDouble("lon", Double.NaN)
                    if (pLat.isNaN() || pLon.isNaN()) continue
                    val kind = if (amenity == "fuel") "petrol" else "dhaba"
                    val name = tags.optString("name", if (kind == "petrol") "Petrol Pump" else "Highway Dhaba")
                        .take(26)
                    poisJson.put(JSONObject().apply {
                        put("x", round1(toLocalX(pLon)))
                        put("z", round1(toLocalZ(pLat)))
                        put("t", kind)
                        put("n", name)
                    })
                    poiCount++
                    continue
                }

                if (type != "way") continue
                val geom = el.optJSONArray("geometry") ?: continue
                if (geom.length() < 2) continue

                val highway = tags.optString("highway")
                val building = tags.optString("building")
                val natural = tags.optString("natural")
                val landuse = tags.optString("landuse")

                if (highway.isNotEmpty() && roadCount < 240) {
                    val rawPts = ArrayList<Pair<Double, Double>>(geom.length())
                    for (j in 0 until geom.length()) {
                        val pt = geom.optJSONObject(j) ?: continue
                        rawPts.add(toLocalX(pt.optDouble("lon")) to toLocalZ(pt.optDouble("lat")))
                    }
                    // Douglas-Peucker simplification (1.4m tolerance preserves true curves/hairpins while dropping GPS jitter)
                    val simplified = douglasPeucker(rawPts, epsilon = 1.4, closed = false, maxPoints = 42)
                    if (simplified.size >= 2) {
                        val pts = JSONArray()
                        for (p in simplified) {
                            pts.put(JSONArray().put(round1(p.first)).put(round1(p.second)))
                        }
                        val surface = tags.optString("surface")
                        val unpaved = surface in setOf("dirt", "unpaved", "gravel", "sand", "mud", "ground") ||
                            highway == "track"
                        val cls = when (highway) {
                            "motorway", "trunk", "motorway_link", "trunk_link" -> "h"
                            "primary", "primary_link", "secondary", "secondary_link" -> "m"
                            "tertiary", "tertiary_link" -> "s"
                            "track" -> "d"
                            else -> if (unpaved) "d" else "r"
                        }
                        val lanes = tags.optString("lanes").toIntOrNull()?.coerceIn(1, 6) ?: 0
                        val width = when {
                            lanes > 0 -> (lanes * 3.45 + 1.2).coerceIn(4.8, 18.0)
                            cls == "h" -> 12.4
                            cls == "m" -> 9.4
                            cls == "s" -> 7.6
                            cls == "d" -> 5.0
                            else -> 6.4
                        }
                        roadsJson.put(JSONObject().apply {
                            put("c", cls)
                            put("w", round1(width))
                            put("p", pts)
                        })
                        roadCount++
                    }
                } else if (building.isNotEmpty() && buildingCount < 340) {
                    val rawRing = ArrayList<Pair<Double, Double>>(geom.length())
                    for (j in 0 until min(geom.length(), 48)) {
                        val pt = geom.optJSONObject(j) ?: continue
                        rawRing.add(toLocalX(pt.optDouble("lon")) to toLocalZ(pt.optDouble("lat")))
                    }
                    if (rawRing.size >= 3) {
                        val first = rawRing.first()
                        val last = rawRing.last()
                        if (hypot(first.first - last.first, first.second - last.second) < 0.4) {
                            rawRing.removeAt(rawRing.lastIndex)
                        }
                    }
                    if (rawRing.size < 3) continue
                    val poly = douglasPeucker(rawRing, epsilon = 0.65, closed = true, maxPoints = 16)
                    var minX = Double.MAX_VALUE
                    var maxX = -Double.MAX_VALUE
                    var minZ = Double.MAX_VALUE
                    var maxZ = -Double.MAX_VALUE
                    var cx = 0.0
                    var cz = 0.0
                    for (p in poly) {
                        minX = min(minX, p.first); maxX = max(maxX, p.first)
                        minZ = min(minZ, p.second); maxZ = max(maxZ, p.second)
                        cx += p.first; cz += p.second
                    }
                    cx /= max(1, poly.size)
                    cz /= max(1, poly.size)
                    val bw = (maxX - minX).coerceIn(3.2, 68.0)
                    val bd = (maxZ - minZ).coerceIn(3.2, 68.0)

                    val hTag = tags.optString("height").replace("m", "").trim().toDoubleOrNull()
                    val levels = tags.optString("building:levels").toDoubleOrNull()
                    val bh = when {
                        hTag != null -> hTag.coerceIn(3.0, 56.0)
                        levels != null -> (levels * 3.25).coerceIn(3.25, 56.0)
                        else -> (3.8 + (abs(cx * 13.7 + cz * 7.3) % 7.8)).coerceIn(3.8, 12.2)
                    }
                    // Estimate principal orientation from longest footprint edge (OBB fallback)
                    var yaw = 0.0
                    var bestLen = 0.0
                    for (j in poly.indices) {
                        val a = poly[j]
                        val b = poly[(j + 1) % poly.size]
                        val dx = b.first - a.first
                        val dz = b.second - a.second
                        val len = hypot(dx, dz)
                        if (len > bestLen) {
                            bestLen = len
                            yaw = kotlin.math.atan2(dx, dz)
                        }
                    }
                    val bKind = when (building) {
                        "commercial", "retail", "office", "apartments", "hotel" -> "c"
                        "industrial", "warehouse", "manufacture" -> "i"
                        "temple", "mosque", "church", "shrine", "cathedral", "chapel", "gurdwara" -> "t"
                        else -> "h"
                    }
                    val roofShape = tags.optString("roof:shape").lowercase()
                    val rf = when {
                        roofShape in setOf("gabled", "hipped", "pyramidal", "pitched") -> "p"
                        roofShape in setOf("dome", "onion") -> "d"
                        else -> ""
                    }
                    val fpJson = JSONArray()
                    for (p in poly) {
                        // Store footprint relative to centroid for compact JSON & float precision
                        fpJson.put(JSONArray().put(round1(p.first - cx)).put(round1(p.second - cz)))
                    }
                    buildingsJson.put(JSONObject().apply {
                        put("x", round1(cx))
                        put("z", round1(cz))
                        put("w", round1(bw))
                        put("d", round1(bd))
                        put("h", round1(bh))
                        put("y", ((yaw * 100.0).roundToInt() / 100.0))
                        put("k", bKind)
                        if (rf.isNotEmpty()) put("rf", rf)
                        if (poly.size >= 3) put("fp", fpJson)
                    })
                    buildingCount++
                } else if ((natural == "water" || natural == "wood" || landuse.isNotEmpty()) && areasJson.length() < 56) {
                    val rawRing = ArrayList<Pair<Double, Double>>(geom.length())
                    for (j in 0 until min(geom.length(), 72)) {
                        val pt = geom.optJSONObject(j) ?: continue
                        rawRing.add(toLocalX(pt.optDouble("lon")) to toLocalZ(pt.optDouble("lat")))
                    }
                    if (rawRing.size >= 3) {
                        val first = rawRing.first()
                        val last = rawRing.last()
                        if (hypot(first.first - last.first, first.second - last.second) < 1.0) {
                            rawRing.removeAt(rawRing.lastIndex)
                        }
                    }
                    val poly = douglasPeucker(rawRing, epsilon = 3.2, closed = true, maxPoints = 24)
                    var minX = Double.MAX_VALUE
                    var maxX = -Double.MAX_VALUE
                    var minZ = Double.MAX_VALUE
                    var maxZ = -Double.MAX_VALUE
                    for (p in poly) {
                        minX = min(minX, p.first); maxX = max(maxX, p.first)
                        minZ = min(minZ, p.second); maxZ = max(maxZ, p.second)
                    }
                    val aw = (maxX - minX).coerceAtLeast(10.0)
                    val ad = (maxZ - minZ).coerceAtLeast(10.0)
                    if (aw > 920.0 && ad > 920.0) continue // Skip massive whole-region polygons
                    val aKind = when {
                        natural == "water" -> "w"
                        natural == "wood" || landuse == "forest" || landuse == "orchard" -> "f"
                        else -> "g"
                    }
                    val fpJson = JSONArray()
                    for (p in poly) {
                        fpJson.put(JSONArray().put(round1(p.first)).put(round1(p.second)))
                    }
                    areasJson.put(JSONObject().apply {
                        put("x", round1((minX + maxX) * 0.5))
                        put("z", round1((minZ + maxZ) * 0.5))
                        put("w", round1(aw))
                        put("d", round1(ad))
                        put("k", aKind)
                        if (poly.size >= 3) put("fp", fpJson)
                    })
                }
            }

            // Fetch real 9x9 terrain elevation grid using the exact same WGS84 ENU radii
            val (elevGrid, minElev, maxElev) = fetchElevationGrid(lat, lon, rN, rM, cosPhi)
            val avgElev = ((minElev + maxElev) * 0.5).roundToInt()

            val root = JSONObject().apply {
                put("name", placeName.take(32))
                put("lat", lat)
                put("lon", lon)
                put("span", HALF_SPAN_M)
                put("gridN", ELEV_GRID)
                put("elev", JSONArray(elevGrid))
                put("minElev", minElev)
                put("maxElev", maxElev)
                put("avgElev", avgElev)
                put("roads", roadsJson)
                put("buildings", buildingsJson)
                put("areas", areasJson)
                put("pois", poisJson)
            }

            RealMapBundle(
                placeName = placeName.take(32),
                lat = lat,
                lon = lon,
                roadCount = roadCount,
                buildingCount = buildingCount,
                poiCount = poiCount,
                minElevM = minElev,
                maxElevM = maxElev,
                payloadJson = root.toString()
            )
        }
    }

    private fun fetchOverpassWithFallback(query: String): String {
        var lastErr: Exception? = null
        val body = "data=" + URLEncoder.encode(query, "UTF-8")
        for (endpoint in OVERPASS_ENDPOINTS) {
            try {
                return httpPost(endpoint, body, timeoutMs = 20000)
            } catch (e: Exception) {
                lastErr = e
            }
        }
        throw lastErr ?: IllegalStateException("Map server unavailable")
    }

    private fun fetchElevationGrid(
        centerLat: Double,
        centerLon: Double,
        rN: Double,
        rM: Double,
        cosPhi: Double
    ): Triple<List<Double>, Int, Int> {
        val lats = ArrayList<String>(ELEV_GRID * ELEV_GRID)
        val lons = ArrayList<String>(ELEV_GRID * ELEV_GRID)
        val radToDeg = 180.0 / PI
        // Row gz = 0..8 maps from North (-span) to South (+span)
        for (gz in 0 until ELEV_GRID) {
            val zM = -HALF_SPAN_M + (gz.toDouble() / (ELEV_GRID - 1)) * (HALF_SPAN_M * 2.0)
            val pLat = centerLat - (zM / rM) * radToDeg
            for (gx in 0 until ELEV_GRID) {
                val xM = -HALF_SPAN_M + (gx.toDouble() / (ELEV_GRID - 1)) * (HALF_SPAN_M * 2.0)
                val pLon = centerLon + (xM / (rN * cosPhi)) * radToDeg
                lats.add("%.5f".format(java.util.Locale.US, pLat))
                lons.add("%.5f".format(java.util.Locale.US, pLon))
            }
        }
        return try {
            val urlStr = "https://api.open-meteo.com/v1/elevation?latitude=${lats.joinToString(",")}&longitude=${lons.joinToString(",")}"
            val raw = httpGet(urlStr, timeoutMs = 12000)
            val arr = JSONObject(raw).optJSONArray("elevation") ?: throw IllegalStateException("No elevation")
            val absVals = ArrayList<Double>(ELEV_GRID * ELEV_GRID)
            var minE = Double.MAX_VALUE
            var maxE = -Double.MAX_VALUE
            for (i in 0 until arr.length()) {
                val v = arr.optDouble(i, 0.0)
                absVals.add(v)
                minE = min(minE, v)
                maxE = max(maxE, v)
            }
            if (absVals.size < ELEV_GRID * ELEV_GRID) throw IllegalStateException("Incomplete elevation")
            val baseElev = absVals[(ELEV_GRID / 2) * ELEV_GRID + (ELEV_GRID / 2)]
            // Relative heights clamped cleanly so terrain slopes feel dramatic yet drivable
            val rel = absVals.map { round1((it - baseElev).coerceIn(-45.0, 65.0)) }
            Triple(rel, minE.roundToInt(), maxE.roundToInt())
        } catch (_: Exception) {
            // Safe flat fallback if elevation endpoint temporarily unreachable
            Triple(List(ELEV_GRID * ELEV_GRID) { 0.0 }, 0, 0)
        }
    }

    private fun httpGet(urlStr: String, timeoutMs: Int): String {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = timeoutMs
            readTimeout = timeoutMs
            setRequestProperty("User-Agent", USER_AGENT)
            setRequestProperty("Accept", "application/json")
        }
        return try {
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.let { BufferedReader(InputStreamReader(it)).use { r -> r.readText() } } ?: ""
            if (code !in 200..299) throw IllegalStateException("HTTP $code")
            body
        } finally {
            conn.disconnect()
        }
    }

    private fun httpPost(urlStr: String, formBody: String, timeoutMs: Int): String {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = timeoutMs
            readTimeout = timeoutMs
            setRequestProperty("User-Agent", USER_AGENT)
            setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
            setRequestProperty("Accept", "application/json")
        }
        return try {
            conn.outputStream.use { os -> os.write(formBody.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.let { BufferedReader(InputStreamReader(it)).use { r -> r.readText() } } ?: ""
            if (code !in 200..299) throw IllegalStateException("Map server HTTP $code")
            body
        } finally {
            conn.disconnect()
        }
    }

    private fun round1(v: Double): Double = (v * 10.0).roundToInt() / 10.0

    /**
     * Iterative Douglas-Peucker polyline/ring simplification preserving geometric curves
     * and corners while stripping redundant GPS jitter vertices.
     */
    private fun douglasPeucker(
        pts: List<Pair<Double, Double>>,
        epsilon: Double,
        closed: Boolean,
        maxPoints: Int
    ): List<Pair<Double, Double>> {
        if (pts.size <= 3) return pts
        val work = if (closed) pts + pts.first() else pts
        val keep = BooleanArray(work.size)
        keep[0] = true
        keep[work.lastIndex] = true
        val eps2 = epsilon * epsilon

        val stack = ArrayDeque<Pair<Int, Int>>()
        stack.addLast(0 to work.lastIndex)
        while (stack.isNotEmpty()) {
            val (start, end) = stack.removeLast()
            if (end - start <= 1) continue
            val ax = work[start].first
            val az = work[start].second
            val bx = work[end].first
            val bz = work[end].second
            val vx = bx - ax
            val vz = bz - az
            val len2 = vx * vx + vz * vz
            var maxDist2 = -1.0
            var maxIdx = -1
            for (i in (start + 1) until end) {
                val px = work[i].first
                val pz = work[i].second
                val d2 = if (len2 < 1e-6) {
                    (px - ax) * (px - ax) + (pz - az) * (pz - az)
                } else {
                    val t = (((px - ax) * vx + (pz - az) * vz) / len2).coerceIn(0.0, 1.0)
                    val cx = ax + vx * t
                    val cz = az + vz * t
                    (px - cx) * (px - cx) + (pz - cz) * (pz - cz)
                }
                if (d2 > maxDist2) {
                    maxDist2 = d2
                    maxIdx = i
                }
            }
            if (maxDist2 > eps2 && maxIdx > start) {
                keep[maxIdx] = true
                stack.addLast(start to maxIdx)
                stack.addLast(maxIdx to end)
            }
        }

        val result = ArrayList<Pair<Double, Double>>()
        for (i in work.indices) {
            if (closed && i == work.lastIndex) continue
            if (keep[i]) result.add(work[i])
        }
        if (result.size <= maxPoints) return result
        // Uniformly cap extreme rings while preserving polygon loop order
        val stride = result.size.toDouble() / maxPoints
        return List(maxPoints) { idx -> result[(idx * stride).toInt().coerceAtMost(result.lastIndex)] }
    }
}
