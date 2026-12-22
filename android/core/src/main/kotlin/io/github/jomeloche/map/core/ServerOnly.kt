package io.github.jomeloche.map.core

import java.io.IOException
import java.util.concurrent.TimeUnit
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Response

class BlockedHostException(host: String) : IOException("Blocked a request to $host")

/**
 * Refuses every request that isn't for the configured server. The API client and the map renderer
 * share one HTTP client with this in it, so a stray URL in a map style can't reach anyone else.
 */
class ServerOnlyInterceptor(private val server: () -> ServerAddress?) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val url = chain.request().url
        if (server()?.isSameServer(url) != true) throw BlockedHostException(url.host)
        return chain.proceed(chain.request())
    }
}

/** The only HTTP client in the app. Redirects are off, so the server can't forward a request either. */
fun serverOnlyHttpClient(server: () -> ServerAddress?): OkHttpClient =
    OkHttpClient.Builder()
        .addInterceptor(ServerOnlyInterceptor(server))
        .followRedirects(false)
        .followSslRedirects(false)
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()
