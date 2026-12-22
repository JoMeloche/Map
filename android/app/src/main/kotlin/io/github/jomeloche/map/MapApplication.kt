package io.github.jomeloche.map

import android.app.Application
import io.github.jomeloche.map.core.MapApi
import io.github.jomeloche.map.core.serverOnlyHttpClient
import io.github.jomeloche.map.trip.ClosureRepository
import io.github.jomeloche.map.trip.GpsLocationProvider
import io.github.jomeloche.map.trip.OfflineVoice
import io.github.jomeloche.map.trip.RoutePlanner
import io.github.jomeloche.map.trip.TripManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import org.maplibre.android.MapLibre
import org.maplibre.android.module.http.HttpRequestUtil

class MapApplication : Application() {
    lateinit var services: Services
        private set

    override fun onCreate() {
        super.onCreate()
        services = Services(this)
    }
}

/** Everything that lives as long as the app. A trip goes on here while the screen is off. */
class Services(app: Application) {
    private val scope: CoroutineScope = MainScope()

    val settings = Settings(app)
    val language = apiLanguage(app.resources.configuration)

    private val http = serverOnlyHttpClient { settings.server.value }
    val api = MapApi(http) { settings.server.value }

    val gps = GpsLocationProvider(app)
    val closures = ClosureRepository(api, settings, scope)
    val voice = OfflineVoice(app, language)
    val planner = RoutePlanner(api, settings, language)
    val trips = TripManager(app, scope, planner, closures, gps, voice, settings.cameraAlerts)

    init {
        // The map renderer must use the client that refuses every host but the server.
        MapLibre.getInstance(app)
        HttpRequestUtil.setOkHttpClient(http)
        HttpRequestUtil.setLogEnabled(false)
    }
}
