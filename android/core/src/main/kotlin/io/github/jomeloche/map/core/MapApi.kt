package io.github.jomeloche.map.core

import java.io.IOException
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

internal val apiJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    coerceInputValues = true
}

enum class ApiErrorCode {
    BAD_REQUEST, OUTSIDE_REGION, NO_ROUTE, RATE_LIMITED, UPSTREAM_UNAVAILABLE, NOT_FOUND,

    /** The server answered with something this app doesn't understand. */
    UNEXPECTED,
}

class ApiException(val code: ApiErrorCode, message: String) : IOException(message)

/** The languages the API accepts. */
enum class ApiLanguage(val routeTag: String, val searchTag: String) {
    ENGLISH("en-CA", "en"),
    FRENCH("fr-FR", "fr"),
}

data class RoutePreferences(
    val avoidTolls: Boolean = false,
    val avoidHighways: Boolean = false,
    val avoidFerries: Boolean = false,
)

data class RouteQuery(
    val stops: List<LatLng>,
    /** Direction of travel in degrees from north. Set only while the vehicle is moving. */
    val heading: Int? = null,
    val alternates: Int = 0,
    val language: ApiLanguage = ApiLanguage.ENGLISH,
    val preferences: RoutePreferences = RoutePreferences(),
)

data class RouteSummary(
    val distanceMeters: Double,
    val durationSeconds: Double,
    /** The main roads, such as "Front Street West, Bay Street". May be empty. */
    val roads: String,
    val cameras: List<RouteCamera> = emptyList(),
)

class RouteAnswer(
    /** The response body as received, for the navigation engine to parse. */
    val osrmJson: ByteArray,
    val routes: List<RouteSummary>,
    val avoidedClosureIds: List<String>,
    /** Full closures still on the first route. */
    val remainingClosureIds: List<String>,
)

data class Place(
    val id: String,
    val name: String,
    val label: String,
    val kind: String,
    val position: LatLng,
    /** For EV charging, such as "CCS, CHAdeMO", the same in both languages. */
    val plugs: String? = null,
    val powerKw: Double? = null,
    val isParkAndRide: Boolean = false,
)

/** A client for the server contract in `docs/api.md`. */
class MapApi(private val http: OkHttpClient, private val server: () -> ServerAddress?) {

    private class CachedFeed(val server: ServerAddress, val etag: String?, val feed: ClosuresFeed)

    @Volatile private var cachedClosures: CachedFeed? = null

    suspend fun route(query: RouteQuery): RouteAnswer {
        val bytes = post("api/route", apiJson.encodeToString(query.toDto()))
        return decoding {
            val dto = apiJson.decodeFromString<RouteDto>(bytes.decodeToString())
            if (dto.routes.isEmpty()) throw ApiException(ApiErrorCode.NO_ROUTE, "No route found")
            RouteAnswer(
                osrmJson = bytes,
                routes = dto.routes.map { route ->
                    RouteSummary(
                        distanceMeters = route.distance,
                        durationSeconds = route.duration,
                        roads = route.legs.mapNotNull { it.summary?.ifBlank { null } }.joinToString(),
                        cameras = route.cameras.mapNotNull { it.toCamera() },
                    )
                },
                avoidedClosureIds = dto.closures.avoided,
                remainingClosureIds = dto.closures.remaining,
            )
        }
    }

    /** [near] is rounded to about a kilometre before it leaves the phone. */
    suspend fun search(text: String, near: LatLng?, language: ApiLanguage): List<Place> {
        val query = text.trim().take(MAX_QUERY_LENGTH)
        if (query.length < MIN_QUERY_LENGTH) return emptyList()
        val coarse = near?.coarse()
        val body = SearchBody(query, coarse?.lat, coarse?.lon, language.searchTag)
        return places(post("api/search", apiJson.encodeToString(body)))
    }

    /** What is at [position], or null when the map has nothing named there. */
    suspend fun reverse(position: LatLng, language: ApiLanguage): Place? {
        val body = ReverseBody(position.lat, position.lon, language.searchTag)
        return places(post("api/reverse", apiJson.encodeToString(body))).firstOrNull()
    }

    /** All closures in the region. The request says nothing about where the phone is. */
    suspend fun closures(): ClosuresFeed {
        val address = requireServer()
        val cached = cachedClosures?.takeIf { it.server == address }
        val request = Request.Builder().url(address.resolve("api/closures"))
        cached?.etag?.let { request.header("If-None-Match", it) }
        return http.newCall(request.build()).await().use { response ->
            if (response.code == 304 && cached != null) return cached.feed
            val bytes = readBody(response)
            decoding { ClosuresFeed.parse(bytes.decodeToString()) }
                .also { cachedClosures = CachedFeed(address, response.header("ETag"), it) }
        }
    }

    /** Who publishes the camera list. The request says nothing about where the phone is. */
    suspend fun cameraSources(): List<ClosureSource> {
        val bytes = get("api/cameras")
        return decoding { apiJson.decodeFromString<CameraListDto>(bytes.decodeToString()).sources }
    }

    /** True when a compatible server answers, even if part of it is degraded. */
    suspend fun isServerUp(): Boolean {
        val bytes = get("api/health")
        return decoding { apiJson.decodeFromString<HealthDto>(bytes.decodeToString()).status != "down" }
    }

    /** [name] comes from [ThemeLook.style]. */
    suspend fun mapStyle(name: String, language: ApiLanguage): StyleDocument {
        val url = requireServer().resolve("map/style/$name.json").newBuilder()
        if (language == ApiLanguage.FRENCH) url.addQueryParameter("lang", "fr")
        val bytes = execute(Request.Builder().url(url.build()).build())
        return decoding { StyleDocument(apiJson.decodeFromString(bytes.decodeToString())) }
    }

    private suspend fun places(bytes: ByteArray): List<Place> = decoding {
        apiJson.decodeFromString<PlacesDto>(bytes.decodeToString()).features.mapNotNull { feature ->
            val (lon, lat) = feature.geometry.coordinates.takeIf { it.size >= 2 } ?: return@mapNotNull null
            with(feature.properties) { Place(id, name, label, kind, LatLng(lat, lon)) }
        }
    }

    private suspend fun get(path: String) =
        execute(Request.Builder().url(requireServer().resolve(path)).build())

    private suspend fun post(path: String, json: String) =
        execute(Request.Builder().url(requireServer().resolve(path)).post(json.toRequestBody(JSON_TYPE)).build())

    private suspend fun execute(request: Request): ByteArray =
        http.newCall(request).await().use { readBody(it) }

    private suspend fun readBody(response: Response): ByteArray {
        val bytes = withContext(Dispatchers.IO) { response.body.bytes() }
        if (response.isSuccessful) return bytes
        val error = try {
            apiJson.decodeFromString<ErrorDto>(bytes.decodeToString()).error
        } catch (_: SerializationException) {
            null
        }
        val code = when (error?.code) {
            "bad_request" -> ApiErrorCode.BAD_REQUEST
            "outside_region" -> ApiErrorCode.OUTSIDE_REGION
            "no_route" -> ApiErrorCode.NO_ROUTE
            "rate_limited" -> ApiErrorCode.RATE_LIMITED
            "upstream_unavailable" -> ApiErrorCode.UPSTREAM_UNAVAILABLE
            "not_found" -> ApiErrorCode.NOT_FOUND
            else -> if (response.code == 429) ApiErrorCode.RATE_LIMITED else ApiErrorCode.UNEXPECTED
        }
        throw ApiException(code, error?.message ?: "HTTP ${response.code}")
    }

    private fun requireServer(): ServerAddress = server() ?: throw IOException("No server address is set")

    private suspend fun <T> decoding(block: () -> T): T = withContext(Dispatchers.Default) {
        try {
            block()
        } catch (e: IllegalArgumentException) { // Includes SerializationException.
            throw ApiException(ApiErrorCode.UNEXPECTED, "Unreadable answer: ${e.message?.lineSequence()?.first()}")
        }
    }

    private companion object {
        const val MIN_QUERY_LENGTH = 2
        const val MAX_QUERY_LENGTH = 200
        val JSON_TYPE = "application/json".toMediaType()
    }
}

private suspend fun Call.await(): Response = suspendCancellableCoroutine { continuation ->
    continuation.invokeOnCancellation { cancel() }
    enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) = continuation.resumeWithException(e)

        override fun onResponse(call: Call, response: Response) =
            continuation.resume(response) { _, unused, _ -> unused.close() }
    })
}

private fun RouteQuery.toDto() = RouteBody(
    locations = stops.mapIndexed { index, stop ->
        LocationDto(stop.lat, stop.lon, heading = heading.takeIf { index == 0 })
    },
    options = CostingOptions(
        AutoOptions(
            useTolls = if (preferences.avoidTolls) 0.0 else 0.5,
            useHighways = if (preferences.avoidHighways) 0.0 else 1.0,
            useFerry = if (preferences.avoidFerries) 0.0 else 0.5,
        ),
    ),
    language = language.routeTag,
    alternates = if (stops.size == 2) alternates else 0,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
private class RouteBody(
    val locations: List<LocationDto>,
    @EncodeDefault val costing: String = "auto",
    @SerialName("costing_options") val options: CostingOptions,
    val language: String,
    @EncodeDefault val units: String = "kilometers",
    val alternates: Int,
)

@Serializable
private class LocationDto(val lat: Double, val lon: Double, val heading: Int? = null)

@Serializable
private class CostingOptions(val auto: AutoOptions)

@Serializable
private class AutoOptions(
    @SerialName("use_tolls") val useTolls: Double,
    @SerialName("use_highways") val useHighways: Double,
    @SerialName("use_ferry") val useFerry: Double,
)

@Serializable
private class SearchBody(val q: String, val lat: Double?, val lon: Double?, val lang: String)

@Serializable
private class ReverseBody(val lat: Double, val lon: Double, val lang: String)

@Serializable
private class RouteDto(
    val routes: List<RouteSummaryDto> = emptyList(),
    val closures: RouteClosuresDto = RouteClosuresDto(),
)

@Serializable
private class RouteSummaryDto(
    val distance: Double,
    val duration: Double,
    val legs: List<LegDto> = emptyList(),
    val cameras: List<CameraDto> = emptyList(),
)

@Serializable
private class CameraDto(val id: String, val kind: String, val name: String = "", val distance: Double) {
    /** Null for a kind that this version of the app doesn't know. */
    fun toCamera(): RouteCamera? =
        CameraKind.entries.firstOrNull { it.apiName == kind }?.let { RouteCamera(id, it, name, distance) }
}

@Serializable
private class CameraListDto(val sources: List<ClosureSource> = emptyList())

@Serializable
private class LegDto(val summary: String? = null)

@Serializable
private class RouteClosuresDto(
    val avoided: List<String> = emptyList(),
    val remaining: List<String> = emptyList(),
)

@Serializable
private class PlacesDto(val features: List<PlaceDto> = emptyList())

@Serializable
private class PlaceDto(val geometry: PointDto, val properties: PlacePropertiesDto)

@Serializable
private class PointDto(val coordinates: List<Double>)

@Serializable
private class PlacePropertiesDto(
    val id: String = "",
    val name: String,
    val label: String = "",
    val kind: String = "",
)

@Serializable
private class HealthDto(val status: String)

@Serializable
private class ErrorDto(val error: ErrorBodyDto)

@Serializable
private class ErrorBodyDto(val code: String, val message: String? = null)
