package io.github.jomeloche.map.core

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.round

data class LatLng(val lat: Double, val lon: Double) {
    /** About one kilometre, which is all that search needs to favour nearby results. */
    fun coarse(): LatLng = LatLng(round(lat * 100) / 100, round(lon * 100) / 100)
}

private const val METERS_PER_DEGREE = 6_371_008.8 * PI / 180

/** Offset in metres from [this] to [other], as east and north. Accurate at road-segment scale. */
internal fun LatLng.offsetTo(other: LatLng): Pair<Double, Double> {
    val east = (other.lon - lon) * METERS_PER_DEGREE * cos(Math.toRadians((lat + other.lat) / 2))
    val north = (other.lat - lat) * METERS_PER_DEGREE
    return east to north
}

fun LatLng.distanceTo(other: LatLng): Double {
    val (east, north) = offsetTo(other)
    return hypot(east, north)
}

/** Degrees clockwise from north, 0 to 360. */
internal fun LatLng.bearingTo(other: LatLng): Double {
    val (east, north) = offsetTo(other)
    return (Math.toDegrees(atan2(east, north)) + 360) % 360
}

/** Smallest angle between two bearings, 0 to 180. */
internal fun bearingDifference(a: Double, b: Double): Double {
    val difference = abs(a - b) % 360
    return if (difference > 180) 360 - difference else difference
}
