package io.github.jomeloche.map.core

import java.time.Instant
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class MapApiTest {
    private val server = MockWebServer()
    private lateinit var address: ServerAddress
    private lateinit var api: MapApi

    @Before
    fun start() {
        server.start()
        address = ServerAddress.parse(server.url("/").toString(), allowCleartext = true)!!
        api = MapApi(serverOnlyHttpClient { address }) { address }
    }

    @After
    fun stop() = server.close()

    private fun respond(body: String, code: Int = 200, vararg headers: Pair<String, String>) {
        val response = MockResponse.Builder().code(code).body(body)
        headers.forEach { (name, value) -> response.addHeader(name, value) }
        server.enqueue(response.build())
    }

    private fun lastBody() = server.takeRequest().let { request ->
        // Nothing about where someone is may appear in a URL.
        assertNull(request.url.query)
        Json.parseToJsonElement(request.body!!.utf8()).jsonObject
    }

    @Test
    fun `route request follows the contract and closures come back`() = runBlocking {
        respond(
            """{"code":"Ok","routes":[{"distance":541000.0,"duration":19800.0,"geometry":"x","legs":[{"summary":"ON 401, A-20"}],
                "cameras":[{"id":"quebec:3","kind":"red_light","name":"Rue Paré","distance":12430,"location":[-73.6,45.4]},
                  {"id":"quebec:4","kind":"something_new","distance":13000}]},
               {"distance":560000.0,"duration":20400.0,"geometry":"y","legs":[]}],"waypoints":[],
               "closures":{"avoided":["quebec511:1"],"remaining":["toronto:2"],"updated_at":"2026-12-22T12:10:00Z"}}""",
        )
        val answer = api.route(
            RouteQuery(
                stops = listOf(LatLng(43.6453, -79.3806), LatLng(45.5019, -73.5674)),
                heading = 90,
                alternates = 2,
                language = ApiLanguage.FRENCH,
                preferences = RoutePreferences(avoidTolls = true),
            ),
        )

        assertEquals(listOf(541000.0, 560000.0), answer.routes.map { it.distanceMeters })
        assertEquals(listOf(RouteCamera("quebec:3", CameraKind.RED_LIGHT, "Rue Paré", 12430.0)), answer.routes[0].cameras)
        assertEquals(emptyList<RouteCamera>(), answer.routes[1].cameras)
        assertEquals(listOf("ON 401, A-20", ""), answer.routes.map { it.roads })
        assertEquals(listOf("quebec511:1"), answer.avoidedClosureIds)
        assertEquals(listOf("toronto:2"), answer.remainingClosureIds)

        val body = lastBody()
        val locations = body.getValue("locations").jsonArray.map { it.jsonObject }
        assertEquals(43.6453, locations[0].getValue("lat").jsonPrimitive.double, 0.0)
        assertEquals(90, locations[0].getValue("heading").jsonPrimitive.int)
        assertFalse("heading" in locations[1])
        assertEquals("auto", body.getValue("costing").jsonPrimitive.content)
        assertEquals("fr-FR", body.getValue("language").jsonPrimitive.content)
        assertEquals("kilometers", body.getValue("units").jsonPrimitive.content)
        assertEquals(2, body.getValue("alternates").jsonPrimitive.int)
        val auto = body.getValue("costing_options").jsonObject.getValue("auto").jsonObject
        assertEquals(0.0, auto.getValue("use_tolls").jsonPrimitive.double, 0.0)
        assertEquals(1.0, auto.getValue("use_highways").jsonPrimitive.double, 0.0)
    }

    @Test
    fun `alternates are not asked for with a stop on the way`() = runBlocking {
        respond("""{"routes":[{"distance":1.0,"duration":1.0}]}""")
        val stop = LatLng(45.0, -75.0)
        api.route(RouteQuery(listOf(stop, stop, stop), alternates = 2))
        assertEquals(0, lastBody().getValue("alternates").jsonPrimitive.int)
    }

    @Test
    fun `search sends a coarse position in the body`() = runBlocking {
        respond(
            """{"type":"FeatureCollection","features":[{"type":"Feature",
               "geometry":{"type":"Point","coordinates":[-73.5665,45.5001]},
               "properties":{"id":"N1","name":"Gare Centrale","label":"Montréal","kind":"railway:station"}}]}""",
        )
        val places = api.search("  gare centrale ", LatLng(45.50193, -73.56741), ApiLanguage.FRENCH)

        assertEquals(LatLng(45.5001, -73.5665), places.single().position)
        val body = lastBody()
        assertEquals("gare centrale", body.getValue("q").jsonPrimitive.content)
        assertEquals("45.5", body.getValue("lat").jsonPrimitive.content)
        assertEquals("-73.57", body.getValue("lon").jsonPrimitive.content)
    }

    @Test
    fun `a one letter search never leaves the phone`() = runBlocking {
        assertTrue(api.search("g", null, ApiLanguage.ENGLISH).isEmpty())
        assertEquals(0, server.requestCount)
    }

    @Test
    fun `errors carry the server's code`() {
        respond("""{"error":{"code":"outside_region","message":"Only Ontario and Quebec"}}""", 400)
        val stops = listOf(LatLng(49.2, -123.1), LatLng(49.3, -123.0))
        val error = assertThrows(ApiException::class.java) { runBlocking { api.route(RouteQuery(stops)) } }
        assertEquals(ApiErrorCode.OUTSIDE_REGION, error.code)
    }

    @Test
    fun `an error page that isn't JSON is still an ApiException`() {
        respond("<html>Bad gateway</html>", 502)
        val error = assertThrows(ApiException::class.java) { runBlocking { api.closures() } }
        assertEquals(ApiErrorCode.UNEXPECTED, error.code)
    }

    @Test
    fun `closures are parsed and reused on 304`() = runBlocking {
        respond(FEED, 200, "ETag" to "\"abc\"")
        respond("", 304)

        val first = api.closures()
        val second = api.closures()

        assertSame(first, second)
        assertNull(server.takeRequest().headers["If-None-Match"])
        assertEquals("\"abc\"", server.takeRequest().headers["If-None-Match"])

        val closure = first.closures.single() // the unreadable feature is skipped
        assertEquals("quebec511:149555", closure.id)
        assertEquals(Severity.PARTIAL, closure.severity)
        assertEquals(Cause.CONSTRUCTION, closure.cause)
        assertEquals(LatLng(45.59, -73.52), closure.lines[0][0])
        assertTrue(closure.isActive(Instant.parse("2026-12-22T12:00:00Z")))
        assertFalse(closure.isActive(Instant.parse("2027-09-01T00:00:00Z")))
        assertEquals("Québec 511", first.source(closure.sourceId)?.name)
    }

    @Test
    fun `a redirect to another host is not followed`() {
        val other = MockWebServer().apply { start() }
        respond("", 302, "Location" to other.url("/api/closures").toString())
        assertThrows(ApiException::class.java) { runBlocking { api.closures() } }
        assertEquals(0, other.requestCount)
        other.close()
    }

    @Test
    fun `the shared client refuses any other host`() {
        val http = serverOnlyHttpClient { address }
        val other = MockWebServer().apply { start() }
        listOf("https://maps.googleapis.com/x", "https://demotiles.maplibre.org/style.json", other.url("/").toString())
            .forEach { url ->
                assertThrows(BlockedHostException::class.java) {
                    http.newCall(okhttp3.Request.Builder().url(url).build()).execute()
                }
            }
        assertEquals(0, other.requestCount)
        other.close()
    }

    @Test
    fun `a map style is asked for by name and language`() = runBlocking {
        respond("""{"version":8,"layers":[{"id":"land","type":"fill"},{"id":"roads_labels","type":"symbol"},{"id":"places","type":"symbol"}]}""")
        assertEquals("roads_labels", api.mapStyle("sunset-dark", ApiLanguage.FRENCH).labelLayer)
        assertEquals("/map/style/sunset-dark.json?lang=fr", server.takeRequest().target)
    }

    private companion object {
        const val FEED = """{"type":"FeatureCollection","updated_at":"2026-12-22T12:10:00Z",
          "sources":[{"id":"quebec511","name":"Québec 511","attribution":"CC-BY 4.0","url":"https://www.quebec511.info",
            "updated_at":"2026-12-22T12:10:00Z","status":"ok"}],
          "features":[
            {"type":"Feature","id":"bad","geometry":{"type":"Point","coordinates":["x"]},"properties":{"id":"bad"}},
            {"type":"Feature","id":"quebec511:149555",
             "geometry":{"type":"LineString","coordinates":[[-73.52,45.59],[-73.51,45.58]]},
             "properties":{"id":"quebec511:149555","source":"quebec511","severity":"partial","cause":"construction",
               "road":"A-25","direction":"both","title":"Refurbishment","description":"1 of 3 lanes closed",
               "starts_at":"2026-12-14T10:00:00Z","ends_at":"2027-08-02T09:00:00Z","updated_at":null}}]}"""
    }
}
