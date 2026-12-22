package io.github.jomeloche.map.core

import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ClosureWatchTest {
    private val now = Instant.parse("2026-12-22T12:00:00Z")

    /** About 7.8 km due east through Montréal's latitude, with a point every 78 m. */
    private val route = RouteLine((0..100).map { LatLng(45.5, -73.6 + it * 0.001) })

    private fun closure(
        id: String,
        vararg points: LatLng,
        severity: Severity = Severity.CLOSED,
        direction: Direction = Direction.BOTH,
        startsAt: Instant? = null,
    ) = Closure(
        id, "test", severity, Cause.CONSTRUCTION, direction, null, id, "", startsAt, null, null,
        listOf(points.toList()),
    )

    private fun feed(vararg closures: Closure) = ClosuresFeed(closures.toList(), emptyList(), now, "{}")

    private val alongRoute = closure("along", LatLng(45.50005, -73.56), LatLng(45.50005, -73.555))

    @Test
    fun `a closure along the route is found where it starts`() {
        val match = route.match(alongRoute)!!
        assertTrue(match.coversRoad)
        assertEquals(40 * 77.9, match.startMeters, 30.0)
        assertEquals(45 * 77.9, match.endMeters, 30.0)
    }

    @Test
    fun `the way the closure was drawn doesn't matter`() {
        assertNotNull(route.match(closure("reversed", LatLng(45.5, -73.555), LatLng(45.5, -73.56))))
    }

    @Test
    fun `a closed cross street is ignored`() {
        assertNull(route.match(closure("cross", LatLng(45.498, -73.56), LatLng(45.502, -73.56))))
    }

    @Test
    fun `a parallel street is ignored`() {
        assertNull(route.match(closure("parallel", LatLng(45.501, -73.56), LatLng(45.501, -73.55))))
    }

    @Test
    fun `the opposite direction of a highway is ignored`() {
        val points = arrayOf(LatLng(45.5, -73.56), LatLng(45.5, -73.55))
        assertNull(route.match(closure("west", *points, direction = Direction.WEST)))
        assertNotNull(route.match(closure("east", *points, direction = Direction.EAST)))
        assertNotNull(route.match(closure("north", *points, direction = Direction.NORTH)))
    }

    @Test
    fun `a short closure still counts`() {
        assertNotNull(route.match(closure("short", LatLng(45.5, -73.56), LatLng(45.5, -73.5597))))
    }

    @Test
    fun `a route that comes back the same way matches each pass on its own`() {
        val out = (0..20).map { LatLng(45.5, -73.6 + it * 0.001) }
        val match = RouteLine(out + out.reversed().drop(1))
            .match(closure("eastbound", LatLng(45.5, -73.598), LatLng(45.5, -73.596), direction = Direction.EAST))!!
        assertTrue("ends at ${match.endMeters}", match.endMeters < 500)
    }

    @Test
    fun `a new closure ahead asks for one reroute`() {
        val watch = ClosureWatch(route, emptyList())
        assertFalse(watch.update(feed(), 0.0, now).shouldReroute)
        assertTrue(watch.update(feed(alongRoute), 0.0, now).shouldReroute)
        assertFalse(watch.update(feed(alongRoute), 50.0, now).shouldReroute)
    }

    @Test
    fun `no reroute for a closure the server couldn't avoid`() {
        val watch = ClosureWatch(route, listOf("along"))
        assertFalse(watch.update(feed(alongRoute), 0.0, now).shouldReroute)
    }

    @Test
    fun `no reroute for lane closures, point reports, future work or closures behind`() {
        val partial = closure("partial", *alongRoute.lines[0].toTypedArray(), severity = Severity.PARTIAL)
        val point = closure("point", LatLng(45.5, -73.56))
        val future = closure("future", *alongRoute.lines[0].toTypedArray(), startsAt = now.plusSeconds(3600))
        assertFalse(ClosureWatch(route, emptyList()).update(feed(partial, point, future), 0.0, now).shouldReroute)
        assertFalse(ClosureWatch(route, emptyList()).update(feed(alongRoute), 5_000.0, now).shouldReroute)
    }

    @Test
    fun `the alert appears within two kilometres and goes away once passed`() {
        val watch = ClosureWatch(route, listOf("along"))
        val feed = feed(alongRoute)
        assertNull(watch.update(feed, 0.0, now).next)
        assertEquals(1_100.0, watch.update(feed, 2_016.0, now).next!!.distanceMeters, 40.0)
        assertEquals(0.0, watch.update(feed, 3_300.0, now).next!!.distanceMeters, 0.0)
        assertNull(watch.update(feed, 4_000.0, now).next)
    }

    @Test
    fun `thousands of closures on a long route match quickly`() {
        val long = RouteLine((0..12_000).map { LatLng(43.6 + it * 0.00016, -79.4 + it * 0.00048) })
        val many = (0 until 3_000).map {
            val start = LatLng(43.6 + it * 0.0006, -79.4 + it * 0.0018 + (it % 3) * 0.01)
            closure("c$it", start, LatLng(start.lat + 0.0016, start.lon + 0.0048))
        }
        val started = System.nanoTime()
        assertTrue(long.match(many).size >= 1_000)
        assertTrue((System.nanoTime() - started) / 1_000_000 < 3_000)
    }
}
