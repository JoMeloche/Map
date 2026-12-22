package io.github.jomeloche.map.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemesTest {
    private val themes = Themes.shared

    @Test
    fun `the shared file has what the app shows`() {
        assertEquals(listOf("classic", "sunset", "circuit"), themes.all.map { it.id })
        assertEquals("Côte au couchant", themes.theme("sunset").name[ApiLanguage.FRENCH])
        assertEquals("sunset-dark", themes.theme("sunset").look(isDark = true).style)
        assertTrue(themes.markers.map { it.id }.containsAll(listOf("grocery", "gas", "fast_food", "restaurant")))
    }

    @Test
    fun `every colour can be read and every marker has one`() {
        val hex = Regex("#[0-9a-f]{6}")
        for (look in themes.all.flatMap { listOf(it.light, it.dark) }) {
            with(look.colors) {
                val all = listOf(
                    panel, ink, muted, line, hover, accent, onAccent, route, routeEdge, otherRoute, otherRouteEdge,
                    pin, position, closed, partial, info, signEdge, land, markerSign,
                ) + markers.values
                all.forEach { assertTrue("$it in ${look.style}", hex.matches(it)) }
                themes.markers.forEach { assertNotNull(markers[it.id]) }
            }
        }
    }

    @Test
    fun `every marker is under a heading`() {
        val groups = themes.markerGroups.map { it.id }.toSet()
        themes.markers.forEach { assertTrue(it.id, it.group in groups) }
    }

    @Test
    fun `an unknown theme is the classic one`() {
        assertEquals("classic", themes.theme("gone").id)
        assertEquals("classic", themes.theme(null).id)
    }

    @Test
    fun `turning on a marker changes only its layer`() {
        val style = StyleDocument(
            Json.parseToJsonElement(
                """{"version":8,"layers":[{"id":"land","type":"fill"},{"id":"names","type":"symbol"},
                   {"id":"marker-gas","type":"symbol","layout":{"visibility":"none","icon-image":"gas"}},
                   {"id":"marker-grocery","type":"symbol","layout":{"visibility":"none"}}]}""",
            ).jsonObject,
        )
        assertEquals("names", style.labelLayer)

        val shown = Json.parseToJsonElement(style.showing(setOf("marker-gas"))).jsonObject
        assertEquals(
            Json.parseToJsonElement(
                """[{"id":"land","type":"fill"},{"id":"names","type":"symbol"},
                   {"id":"marker-gas","type":"symbol","layout":{"visibility":"visible","icon-image":"gas"}},
                   {"id":"marker-grocery","type":"symbol","layout":{"visibility":"none"}}]""",
            ).jsonArray,
            shown["layers"],
        )
    }
}
