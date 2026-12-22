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
    suspend fun plan(from: Location, stops: List<LatLng>, alternates: Int): List<PlannedRoute> {
        val answer = api.route(
            RouteQuery(
                stops = listOf(LatLng(from.latitude, from.longitude)) + stops,
                heading = from.bearing.toInt().mod(360).takeIf { from.hasBearing() && from.speed > MOVING },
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

        /** Metres per second. Below this, the direction GPS reports is noise. */
        const val MOVING = 2f
    }
}

fun GeographicCoordinate.toLatLng() = LatLng(lat, lng)

fun LatLng.toGeographic() = GeographicCoordinate(lat, lon)
