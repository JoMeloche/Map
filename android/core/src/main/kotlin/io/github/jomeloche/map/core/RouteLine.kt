package io.github.jomeloche.map.core

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.hypot

/** Where a closure touches a route, in metres from the start of the route. */
data class ClosureOnRoute(
    val closure: Closure,
    val startMeters: Double,
    val endMeters: Double,
    /** False for a point report, which may be about a cross street. */
    val coversRoad: Boolean,
)

/** A route's geometry, indexed so that thousands of closures can be matched against it quickly. */
class RouteLine(private val points: List<LatLng>) {

    private class Hit(val along: Double, val away: Double, val bearing: Double)

    private val startOf = DoubleArray(points.size)
    private val grid = HashMap<Long, MutableList<Int>>()

    val lengthMeters: Double

    init {
        for (i in 1 until points.size) {
            startOf[i] = startOf[i - 1] + points[i - 1].distanceTo(points[i])
            forEachCell(points[i - 1], points[i]) { grid.getOrPut(it) { mutableListOf() }.add(i - 1) }
        }
        lengthMeters = startOf.lastOrNull() ?: 0.0
    }

    fun match(closures: List<Closure>): List<ClosureOnRoute> =
        closures.mapNotNull(::match).sortedBy { it.startMeters }

    fun match(closure: Closure): ClosureOnRoute? {
        val stretches = closure.lines.filter { it.size > 1 }.flatMap { matchStretch(it, closure.direction) }
        if (stretches.isNotEmpty()) {
            return ClosureOnRoute(closure, stretches.minOf { it.first }, stretches.maxOf { it.second }, true)
        }
        return closure.lines.filter { it.size == 1 }
            .mapNotNull { nearest(it[0], POINT_TOLERANCE) { true } }
            .minByOrNull { it.away }
            ?.let { ClosureOnRoute(closure, it.along, it.along, false) }
    }

    /**
     * The parts of [line] that run along the route, not just across it. A closed side street touches
     * the route for a few metres at an angle, and that must not raise an alert.
     */
    private fun matchStretch(line: List<LatLng>, direction: Direction): List<Pair<Double, Double>> {
        val found = mutableListOf<Pair<Double, Double>>()
        val run = mutableListOf<Hit>()
        val length = line.zipWithNext { a, b -> a.distanceTo(b) }.sum()
        val needed = minOf(MIN_OVERLAP, length * 0.6)

        fun endRun() {
            if (run.size > 1) {
                val from = run.minOf { it.along }
                val to = run.maxOf { it.along }
                if (to - from >= needed) found += from to to
            }
            run.clear()
        }

        for ((a, b) in line.zipWithNext()) {
            val segment = a.distanceTo(b)
            if (segment == 0.0) continue
            val bearing = a.bearingTo(b)
            val steps = maxOf(1, (segment / SAMPLE_SPACING).toInt())
            for (step in 0..steps) {
                val hit = nearest(interpolate(a, b, step.toDouble() / steps), LINE_TOLERANCE) {
                    isParallel(it, bearing) && allows(direction, it)
                }
                // A jump means the route passes here twice. Treat each pass on its own.
                if (hit == null || (run.isNotEmpty() && abs(hit.along - run.last().along) > MAX_JUMP)) endRun()
                if (hit != null) run += hit
            }
        }
        endRun()
        return found
    }

    private fun isParallel(route: Double, closure: Double): Boolean {
        val difference = bearingDifference(route, closure)
        return minOf(difference, 180 - difference) <= MAX_ANGLE
    }

    /** A highway signed "east" can bend a long way, so only the clearly opposite direction is ruled out. */
    private fun allows(direction: Direction, route: Double): Boolean =
        direction.bearing == null || bearingDifference(direction.bearing, route) <= 120

    private inline fun nearest(point: LatLng, tolerance: Double, accept: (bearing: Double) -> Boolean): Hit? {
        var best: Hit? = null
        for (row in -1L..1L) for (column in -1L..1L) {
            val segments = grid[key(cell(point.lat) + row, cell(point.lon) + column)] ?: continue
            for (i in segments) {
                val (ex, ey) = points[i].offsetTo(points[i + 1])
                val (px, py) = points[i].offsetTo(point)
                val squared = ex * ex + ey * ey
                if (squared == 0.0) continue
                val t = ((px * ex + py * ey) / squared).coerceIn(0.0, 1.0)
                val away = hypot(px - t * ex, py - t * ey)
                if (away > tolerance || (best != null && away >= best.away)) continue
                val bearing = points[i].bearingTo(points[i + 1])
                if (accept(bearing)) best = Hit(startOf[i] + t * (startOf[i + 1] - startOf[i]), away, bearing)
            }
        }
        return best
    }

    private inline fun forEachCell(a: LatLng, b: LatLng, action: (Long) -> Unit) {
        for (row in minOf(cell(a.lat), cell(b.lat))..maxOf(cell(a.lat), cell(b.lat))) {
            for (column in minOf(cell(a.lon), cell(b.lon))..maxOf(cell(a.lon), cell(b.lon))) {
                action(key(row, column))
            }
        }
    }

    private fun interpolate(a: LatLng, b: LatLng, t: Double) =
        LatLng(a.lat + (b.lat - a.lat) * t, a.lon + (b.lon - a.lon) * t)

    private fun cell(degrees: Double): Long = floor(degrees / CELL_DEGREES).toLong()

    private fun key(row: Long, column: Long): Long = row * 1_000_003 + column

    private companion object {
        /** At least 200 m in both directions anywhere in Canada south of 75 degrees. */
        const val CELL_DEGREES = 0.01
        const val SAMPLE_SPACING = 15.0
        const val LINE_TOLERANCE = 25.0
        const val POINT_TOLERANCE = 20.0
        const val MIN_OVERLAP = 50.0
        const val MAX_ANGLE = 35.0
        const val MAX_JUMP = 200.0
    }
}
