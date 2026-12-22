package io.github.jomeloche.map.core

import java.time.Duration
import java.time.Instant

enum class CameraKind(val apiName: String) {
    RED_LIGHT("red_light"),
    SPEED("speed"),
    SPEED_AND_RED_LIGHT("speed_and_red_light"),
    MOBILE_SPEED("mobile_speed"),
}

/** A camera that a route drives past, [distanceMeters] from its start. [name] is the publisher's text. */
data class RouteCamera(val id: String, val kind: CameraKind, val name: String, val distanceMeters: Double)

data class CameraAhead(val camera: RouteCamera, val distanceMeters: Double)

data class CameraStatus(
    /** The next camera, once it is close enough to show. */
    val next: CameraAhead?,
    /** Set once for each camera, when it is time to speak. */
    val toAnnounce: RouteCamera?,
)

/**
 * Follows the cameras along one route. Make a new one for each route, with the [announced] of the last
 * one, so that a new route doesn't repeat an alert. Everything is worked out on the phone.
 */
class CameraWatch(cameras: List<RouteCamera>, announced: Map<String, Instant> = emptyMap()) {
    /** When each camera was announced, by id. */
    var announced: Map<String, Instant> = announced
        private set

    private class Entry(val camera: RouteCamera) {
        var isDue = false
    }

    private val entries = cameras.sortedBy { it.distanceMeters }.map(::Entry)
    private val fromLastRoute = announced
    private var last: Pair<Instant, Double>? = null
    private var estimatedSpeed = 0.0

    /** [speed] is in metres per second. When the phone doesn't know it, it comes from the progress. */
    fun update(traveledMeters: Double, speed: Double?, now: Instant): CameraStatus {
        last?.let { (time, meters) ->
            val seconds = Duration.between(time, now).toMillis() / 1000.0
            if (seconds >= 0.5) {
                estimatedSpeed = ((traveledMeters - meters) / seconds).coerceAtLeast(0.0)
                last = now to traveledMeters
            }
        } ?: run { last = now to traveledMeters }

        val alertDistance = ((speed ?: estimatedSpeed) * SECONDS_AHEAD).coerceIn(MIN_DISTANCE, MAX_DISTANCE)
        val ahead = entries.filter { it.camera.distanceMeters >= traveledMeters }
        val newlyDue = ahead.filter { !it.isDue && it.camera.distanceMeters - traveledMeters <= alertDistance }
        newlyDue.forEach { it.isDue = true }

        // When two are due together, only the nearer one is spoken.
        val toAnnounce = newlyDue.firstOrNull()?.camera?.takeUnless { camera ->
            fromLastRoute[camera.id]?.let { Duration.between(it, now) < REPEAT_AFTER } ?: false
        }
        toAnnounce?.let { announced = announced + (it.id to now) }
        return CameraStatus(
            next = ahead.firstOrNull { it.isDue }?.camera?.let { CameraAhead(it, it.distanceMeters - traveledMeters) },
            toAnnounce = toAnnounce,
        )
    }

    private companion object {
        const val SECONDS_AHEAD = 15
        const val MIN_DISTANCE = 200.0
        const val MAX_DISTANCE = 500.0
        val REPEAT_AFTER: Duration = Duration.ofMinutes(2)
    }
}
