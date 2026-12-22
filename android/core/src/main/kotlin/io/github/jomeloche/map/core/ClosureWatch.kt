package io.github.jomeloche.map.core

import java.time.Instant

data class ClosureAhead(val closure: Closure, val distanceMeters: Double, val coversRoad: Boolean)

data class ClosureStatus(
    /** The next closure to tell the driver about, if one is close enough. */
    val next: ClosureAhead?,
    /** True once for each full closure that appears on the road ahead after the trip started. */
    val shouldReroute: Boolean,
)

/**
 * Follows the closures along one route. Make a new one for each route.
 *
 * @param knownOnRoute full closures the server already said it couldn't avoid. Asking for another
 *   route because of them would only return the same one.
 */
class ClosureWatch(private val line: RouteLine, knownOnRoute: Collection<String>) {
    /** The closures this won't ask to reroute for again. Pass them on when the route changes. */
    @Volatile
    var handledIds: Set<String> = knownOnRoute.toSet()
        private set

    private var matchedFeed: ClosuresFeed? = null
    private var matches: List<ClosureOnRoute> = emptyList()

    fun update(feed: ClosuresFeed, traveledMeters: Double, now: Instant): ClosureStatus {
        if (feed !== matchedFeed) {
            matches = line.match(feed.closures)
            matchedFeed = feed
        }
        val ahead = matches.filter { it.endMeters >= traveledMeters && it.closure.isActive(now) }

        val blocking = ahead.filter {
            it.closure.severity == Severity.CLOSED && it.coversRoad &&
                it.startMeters - traveledMeters >= MIN_REROUTE_DISTANCE && it.closure.id !in handledIds
        }
        handledIds = handledIds + blocking.map { it.closure.id }

        val next = ahead.firstOrNull {
            it.closure.severity != Severity.INFO && it.startMeters - traveledMeters <= ALERT_DISTANCE
        }
        return ClosureStatus(
            next = next?.let {
                ClosureAhead(it.closure, (it.startMeters - traveledMeters).coerceAtLeast(0.0), it.coversRoad)
            },
            shouldReroute = blocking.isNotEmpty(),
        )
    }

    private companion object {
        const val ALERT_DISTANCE = 2_000.0

        /** Closer than this there is no time to turn off, so the driver gets the alert only. */
        const val MIN_REROUTE_DISTANCE = 200.0
    }
}
