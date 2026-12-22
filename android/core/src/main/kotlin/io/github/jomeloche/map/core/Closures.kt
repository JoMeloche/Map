package io.github.jomeloche.map.core

import java.time.Instant
import java.time.format.DateTimeParseException
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive

enum class Severity { CLOSED, PARTIAL, INFO }

enum class Cause { CONSTRUCTION, INCIDENT, EVENT, WEATHER, OTHER }

enum class Direction(val bearing: Double?) {
    NORTH(0.0), EAST(90.0), SOUTH(180.0), WEST(270.0), BOTH(null), UNKNOWN(null)
}

data class Closure(
    val id: String,
    val sourceId: String,
    val severity: Severity,
    val cause: Cause,
    val direction: Direction,
    val road: String?,
    val title: String,
    val description: String,
    val startsAt: Instant?,
    val endsAt: Instant?,
    val updatedAt: Instant?,
    /** Each has one point for a point report, or two and more for a stretch of road. */
    val lines: List<List<LatLng>>,
) {
    fun isActive(now: Instant): Boolean =
        (startsAt == null || !startsAt.isAfter(now)) && (endsAt == null || endsAt.isAfter(now))
}

@Serializable
data class ClosureSource(
    val id: String,
    val name: String,
    val attribution: String = "",
    val url: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    val status: String = "ok",
)

class ClosuresFeed(
    val closures: List<Closure>,
    val sources: List<ClosureSource>,
    val updatedAt: Instant?,
    /** The GeoJSON as received, for the map layer. */
    val geoJson: String,
) {
    private val byId = closures.associateBy { it.id }

    fun closure(id: String): Closure? = byId[id]

    fun source(id: String): ClosureSource? = sources.firstOrNull { it.id == id }

    companion object {
        /** Skips a feature it can't read, so that one bad record doesn't hide every other closure. */
        fun parse(text: String): ClosuresFeed {
            val dto = apiJson.decodeFromString<FeedDto>(text)
            return ClosuresFeed(
                closures = dto.features.mapNotNull(::closureOrNull),
                sources = dto.sources,
                updatedAt = instantOrNull(dto.updatedAt),
                geoJson = text,
            )
        }
    }
}

@Serializable
private class FeedDto(
    @SerialName("updated_at") val updatedAt: String? = null,
    val sources: List<ClosureSource> = emptyList(),
    val features: List<JsonObject> = emptyList(),
)

@Serializable
private class ClosureDto(
    val id: String,
    val source: String,
    val severity: String,
    val cause: String = "other",
    val direction: String = "unknown",
    val road: String? = null,
    val title: String = "",
    val description: String = "",
    @SerialName("starts_at") val startsAt: String? = null,
    @SerialName("ends_at") val endsAt: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
)

private fun closureOrNull(feature: JsonObject): Closure? = try {
    val dto = apiJson.decodeFromJsonElement<ClosureDto>(feature.getValue("properties"))
    val lines = geometryLines(feature.getValue("geometry") as JsonObject)
    if (lines.isEmpty()) null else dto.toClosure(lines)
} catch (_: IllegalArgumentException) { // includes SerializationException and bad numbers
    null
} catch (_: NoSuchElementException) {
    null
} catch (_: ClassCastException) {
    null
} catch (_: IndexOutOfBoundsException) {
    null
}

private fun ClosureDto.toClosure(lines: List<List<LatLng>>) = Closure(
    id = id,
    sourceId = source,
    severity = when (severity) {
        "closed" -> Severity.CLOSED
        "partial" -> Severity.PARTIAL
        else -> Severity.INFO
    },
    cause = when (cause) {
        "construction" -> Cause.CONSTRUCTION
        "incident" -> Cause.INCIDENT
        "event" -> Cause.EVENT
        "weather" -> Cause.WEATHER
        else -> Cause.OTHER
    },
    direction = when (direction) {
        "N" -> Direction.NORTH
        "E" -> Direction.EAST
        "S" -> Direction.SOUTH
        "W" -> Direction.WEST
        "both" -> Direction.BOTH
        else -> Direction.UNKNOWN
    },
    road = road,
    title = title,
    description = description,
    startsAt = instantOrNull(startsAt),
    endsAt = instantOrNull(endsAt),
    updatedAt = instantOrNull(updatedAt),
    lines = lines,
)

private fun geometryLines(geometry: JsonObject): List<List<LatLng>> {
    val coordinates = geometry.getValue("coordinates").jsonArray
    return when (geometry.getValue("type").jsonPrimitive.content) {
        "Point" -> listOf(listOf(position(coordinates)))
        "LineString" -> listOf(line(coordinates))
        "MultiLineString" -> coordinates.map(::line)
        else -> emptyList()
    }.filter { it.isNotEmpty() }
}

private fun line(element: JsonElement): List<LatLng> = element.jsonArray.map { position(it.jsonArray) }

private fun position(array: JsonArray): LatLng =
    LatLng(lat = array[1].jsonPrimitive.double, lon = array[0].jsonPrimitive.double)

internal fun instantOrNull(text: String?): Instant? = try {
    text?.let(Instant::parse)
} catch (_: DateTimeParseException) {
    null
}
