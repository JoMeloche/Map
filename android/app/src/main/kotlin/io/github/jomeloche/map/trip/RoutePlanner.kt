package io.github.jomeloche.map.trip

import android.location.Location
import io.github.jomeloche.map.Settings
import io.github.jomeloche.map.core.ApiErrorCode
import io.github.jomeloche.map.core.ApiException
import io.github.jomeloche.map.core.ApiLanguage
import io.github.jomeloche.map.core.LatLng
import io.github.jomeloche.map.core.MapApi
import io.github.jomeloche.map.core.RouteLine
import io.github.jomeloche.map.core.RouteQuery
import io.github.jomeloche.map.core.RouteSummary
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import uniffi.ferrostar.GeographicCoordinate
import uniffi.ferrostar.ParsingException
import uniffi.ferrostar.Route
import uniffi.ferrostar.UserLocation
import uniffi.ferrostar.createOsrmResponseParser

class PlannedRoute(
    val route: Route,
    val summary: RouteSummary,
    val line: RouteLine,
    /** Full closures the server says are still on this route. Known for the first route only. */
    val unavoidable: List<String>,
    val avoidedCount: Int,
)

class RoutePlanner(
    private val api: MapApi,
    private val settings: Settings,
    private val language: ApiLanguage,
) {
    /**
     * Asks the server for routes. This calls the API itself rather than through Ferrostar's Valhalla
     * provider, because Ferrostar drops the `closures` part of the answer.
     */
    suspend fun plan(from: Start, stops: List<LatLng>, alternates: Int): List<PlannedRoute> {
        val answer = api.route(
            RouteQuery(
                stops = listOf(from.position) + stops,
                heading = from.heading,
                alternates = alternates,
                language = language,
                preferences = settings.route.value,
            ),
        )
        return withContext(Dispatchers.Default) {
            val routes = try {
                createOsrmResponseParser(POLYLINE_PRECISION).parseResponse(answer.osrmJson)
            } catch (e: ParsingException) {
                throw ApiException(ApiErrorCode.UNEXPECTED, "Unreadable route: ${e.message}")
            }
            routes.zip(answer.routes).mapIndexed { index, (route, summary) ->
                PlannedRoute(
                    route = route,
                    summary = summary,
                    line = RouteLine(route.geometry.map { it.toLatLng() }),
                    unavoidable = if (index == 0) answer.remainingClosureIds else emptyList(),
                    avoidedCount = if (index == 0) answer.avoidedClosureIds.size else 0,
                )
            }
        }
    }

    private companion object {
        const val POLYLINE_PRECISION = 6u
    }
}

/** Where a route begins. The heading keeps it from starting with a U-turn. */
class Start(val position: LatLng, val heading: Int?)

/** Metres per second. Below this, the direction GPS reports is noise. */
private const val MOVING = 2.0

fun Location.toStart() = Start(
    LatLng(latitude, longitude),
    heading = bearing.toInt().mod(360).takeIf { hasBearing() && speed > MOVING },
)

/**
 * Not through Ferrostar's `toAndroidLocation`, which loses the speed. Ferrostar also leaves the speed
 * out when the phone gives no accuracy for it, so a missing speed doesn't mean standing still.
 */
fun UserLocation.toStart() = Start(
    coordinates.toLatLng(),
    heading = courseOverGround?.degrees?.toInt()?.mod(360)?.takeIf { (speed?.value ?: Double.MAX_VALUE) > MOVING },
)

fun GeographicCoordinate.toLatLng() = LatLng(lat, lng)

fun LatLng.toGeographic() = GeographicCoordinate(lat, lon)
