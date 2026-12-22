package io.github.jomeloche.map

import android.content.Context
import android.content.res.Configuration
import androidx.core.content.edit
import io.github.jomeloche.map.core.ApiLanguage
import io.github.jomeloche.map.core.RoutePreferences
import io.github.jomeloche.map.core.ServerAddress
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Kept on this phone only. Holds no places, searches or trips. */
class Settings(context: Context) {
    private val stored = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    private val _server = MutableStateFlow(parseServer(stored.getString(SERVER, null) ?: BuildConfig.DEFAULT_SERVER))
    val server: StateFlow<ServerAddress?> = _server.asStateFlow()

    private val _welcomed = MutableStateFlow(stored.getBoolean(WELCOMED, false))
    val welcomed: StateFlow<Boolean> = _welcomed.asStateFlow()

    private val _route = MutableStateFlow(
        RoutePreferences(
            avoidTolls = stored.getBoolean(AVOID_TOLLS, false),
            avoidHighways = stored.getBoolean(AVOID_HIGHWAYS, false),
            avoidFerries = stored.getBoolean(AVOID_FERRIES, false),
        ),
    )
    val route: StateFlow<RoutePreferences> = _route.asStateFlow()

    fun setServer(address: ServerAddress) {
        stored.edit { putString(SERVER, address.toString()) }
        _server.value = address
    }

    fun setWelcomed() {
        stored.edit { putBoolean(WELCOMED, true) }
        _welcomed.value = true
    }

    fun setRoute(preferences: RoutePreferences) {
        stored.edit {
            putBoolean(AVOID_TOLLS, preferences.avoidTolls)
            putBoolean(AVOID_HIGHWAYS, preferences.avoidHighways)
            putBoolean(AVOID_FERRIES, preferences.avoidFerries)
        }
        _route.value = preferences
    }

    companion object {
        private const val SERVER = "server"
        private const val WELCOMED = "welcomed"
        private const val AVOID_TOLLS = "avoid_tolls"
        private const val AVOID_HIGHWAYS = "avoid_highways"
        private const val AVOID_FERRIES = "avoid_ferries"

        /** Debug builds also accept plain HTTP, to reach a server on your own computer. */
        fun parseServer(text: String): ServerAddress? = ServerAddress.parse(text, allowCleartext = BuildConfig.DEBUG)
    }
}

fun apiLanguage(configuration: Configuration): ApiLanguage =
    if (configuration.locales[0].language == "fr") ApiLanguage.FRENCH else ApiLanguage.ENGLISH
