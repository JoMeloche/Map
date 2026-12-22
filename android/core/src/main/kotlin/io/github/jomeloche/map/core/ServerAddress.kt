package io.github.jomeloche.map.core

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/** The one server this app talks to. */
class ServerAddress private constructor(val url: HttpUrl) {

    fun resolve(path: String): HttpUrl =
        url.newBuilder().addPathSegments(path.trimStart('/')).build()

    fun isSameServer(other: HttpUrl): Boolean =
        other.scheme == url.scheme && other.host == url.host && other.port == url.port

    override fun toString(): String = url.toString().trimEnd('/')

    override fun equals(other: Any?): Boolean = other is ServerAddress && other.url == url

    override fun hashCode(): Int = url.hashCode()

    companion object {
        /**
         * Reads what a person typed, for example `map.example.org`. Returns null when it isn't an
         * address, or when it is plain HTTP and [allowCleartext] is off: routes and searches would
         * be readable by anyone on the way.
         */
        fun parse(text: String, allowCleartext: Boolean = false): ServerAddress? {
            val trimmed = text.trim()
            if (trimmed.isEmpty()) return null
            val withScheme = if ("://" in trimmed) trimmed else "https://$trimmed"
            val parsed = withScheme.toHttpUrlOrNull() ?: return null
            if (!parsed.isHttps && !allowCleartext) return null
            if (parsed.username.isNotEmpty() || parsed.password.isNotEmpty()) return null
            val clean = parsed.newBuilder().query(null).fragment(null).build().toString().trimEnd('/')
            return clean.toHttpUrlOrNull()?.let(::ServerAddress)
        }
    }
}
