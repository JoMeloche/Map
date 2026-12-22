package io.github.jomeloche.map.core

import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CameraWatchTest {
    private val start = Instant.parse("2026-12-22T12:00:00Z")

    private fun camera(id: String, at: Double) = RouteCamera(id, CameraKind.SPEED, "", at)

    @Test
    fun `alerts 15 seconds ahead, between 200 and 500 metres`() {
        fun firstAlert(speed: Double): Int {
            val watch = CameraWatch(listOf(camera("a", 2_000.0)))
            return (0..2_000).first { watch.update(it.toDouble(), speed, start).next != null }
        }
        assertEquals(1_800, firstAlert(speed = 5.0))
        assertEquals(1_700, firstAlert(speed = 20.0))
        assertEquals(1_500, firstAlert(speed = 40.0))
    }

    @Test
    fun `is spoken once and shown until passed, even after slowing down`() {
        val watch = CameraWatch(listOf(camera("a", 1_000.0)))
        assertEquals("a", watch.update(600.0, 30.0, start).toAnnounce?.id)
        val slower = watch.update(610.0, 1.0, start.plusSeconds(5))
        assertNull(slower.toAnnounce)
        assertEquals(390.0, slower.next!!.distanceMeters, 0.01)
        assertNull(watch.update(1_001.0, 10.0, start.plusSeconds(60)).next)
    }

    @Test
    fun `of two due together only the nearer is spoken`() {
        val watch = CameraWatch(listOf(camera("far", 1_050.0), camera("near", 1_000.0)))
        assertEquals("near", watch.update(850.0, 10.0, start).toAnnounce?.id)
        val passed = watch.update(1_010.0, 10.0, start.plusSeconds(16))
        assertNull(passed.toAnnounce)
        assertEquals("far", passed.next!!.camera.id)
    }

    @Test
    fun `a new route repeats an alert only after two minutes`() {
        val first = CameraWatch(listOf(camera("a", 100.0)))
        first.update(0.0, 10.0, start)
        fun again(seconds: Long) =
            CameraWatch(listOf(camera("a", 100.0)), first.announced).update(0.0, 10.0, start.plusSeconds(seconds))
        assertNull(again(60).toAnnounce)
        assertEquals("a", again(60).next!!.camera.id)
        assertEquals("a", again(121).toAnnounce?.id)
    }

    @Test
    fun `without a speed the progress gives one`() {
        val watch = CameraWatch(listOf(camera("a", 1_000.0)))
        watch.update(530.0, null, start)
        assertEquals("a", watch.update(560.0, null, start.plusSeconds(1)).toAnnounce?.id)
    }
}
