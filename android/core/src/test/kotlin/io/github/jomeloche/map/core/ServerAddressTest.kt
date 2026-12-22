package io.github.jomeloche.map.core

import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerAddressTest {
    @Test
    fun `a bare host means https`() {
        assertEquals("https://map.example.org", ServerAddress.parse(" map.example.org/ ").toString())
    }

    @Test
    fun `plain http needs to be allowed`() {
        assertNull(ServerAddress.parse("http://10.0.2.2:8080"))
        assertNotNull(ServerAddress.parse("http://10.0.2.2:8080", allowCleartext = true))
    }

    @Test
    fun `nonsense is refused`() {
        listOf("", "   ", "ftp://map.example.org", "https://", "https://me:secret@map.example.org")
            .forEach { assertNull(it, ServerAddress.parse(it)) }
    }

    @Test
    fun `a path is kept in front of the API path`() {
        val address = ServerAddress.parse("https://example.org/map/")!!
        assertEquals("https://example.org/map/api/route", address.resolve("api/route").toString())
    }

    @Test
    fun `another scheme, host or port is another server`() {
        val address = ServerAddress.parse("https://map.example.org")!!
        assertTrue(address.isSameServer("https://map.example.org/map/tiles/1/2/3.mvt".toHttpUrl()))
        listOf("http://map.example.org/", "https://map.example.org:8443/", "https://example.org/")
            .forEach { assertFalse(address.isSameServer(it.toHttpUrl())) }
    }
}
