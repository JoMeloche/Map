package io.github.jomeloche.map.core

import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Test

class FormatTest {
    @Test
    fun distances() {
        assertEquals("850 m", formatDistance(847.0, Locale.CANADA))
        assertEquals("1.0 km", formatDistance(998.0, Locale.CANADA))
        assertEquals("1,5 km", formatDistance(1_520.0, Locale.CANADA_FRENCH))
        assertEquals("541 km", formatDistance(541_000.0, Locale.CANADA))
    }

    @Test
    fun durations() {
        assertEquals("1 min", formatDuration(5.0))
        assertEquals("59 min", formatDuration(59 * 60.0))
        assertEquals("1 h", formatDuration(3_590.0))
        assertEquals("5 h 30 min", formatDuration(19_800.0))
    }
}
