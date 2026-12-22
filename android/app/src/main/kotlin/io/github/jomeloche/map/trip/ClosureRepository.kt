package io.github.jomeloche.map.trip

import io.github.jomeloche.map.Settings
import io.github.jomeloche.map.core.ClosuresFeed
import io.github.jomeloche.map.core.MapApi
import java.io.IOException
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.stateIn

data class Closures(
    val feed: ClosuresFeed? = null,
    /** The last refresh failed, so [feed] may be out of date. */
    val isStale: Boolean = false,
)

/** Refreshes the closures every two minutes while the map is on screen or a trip is running. */
class ClosureRepository(api: MapApi, settings: Settings, scope: CoroutineScope) {
    @OptIn(ExperimentalCoroutinesApi::class)
    val closures: StateFlow<Closures> = settings.server.flatMapLatest { server ->
        flow {
            if (server == null) return@flow
            var current = Closures()
            while (true) {
                current = try {
                    Closures(api.closures())
                } catch (_: IOException) {
                    current.copy(isStale = true)
                }
                emit(current)
                delay(if (current.isStale) 30.seconds else 2.minutes)
            }
        }
    }.stateIn(scope, SharingStarted.WhileSubscribed(stopTimeoutMillis = 5_000), Closures())
}
