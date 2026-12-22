package io.github.jomeloche.map

import android.location.Location
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.stadiamaps.ferrostar.core.NavigationUiState
import com.stadiamaps.ferrostar.core.NavigationViewModel
import com.stadiamaps.ferrostar.core.annotation.valhalla.valhallaExtendedOSRMAnnotationPublisher
import com.stadiamaps.ferrostar.core.location.toUserLocation
import io.github.jomeloche.map.core.ApiErrorCode
import io.github.jomeloche.map.core.ApiException
import io.github.jomeloche.map.core.Closure
import io.github.jomeloche.map.core.ClosureOnRoute
import io.github.jomeloche.map.core.ClosureSource
import io.github.jomeloche.map.core.LatLng
import io.github.jomeloche.map.core.MapApi
import io.github.jomeloche.map.core.Place
import io.github.jomeloche.map.core.ServerAddress
import io.github.jomeloche.map.core.Severity
import io.github.jomeloche.map.core.StyleDocument
import io.github.jomeloche.map.core.serverOnlyHttpClient
import io.github.jomeloche.map.trip.PlannedRoute
import io.github.jomeloche.map.trip.Trip
import io.github.jomeloche.map.trip.toStart
import java.io.IOException
import java.time.Instant
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

enum class Problem { NETWORK, OUTSIDE_REGION, NO_ROUTE, BUSY, SERVER, GPS_OFF, GPS_PERMISSION, GPS_NO_FIX }

private fun IOException.toProblem(): Problem = when ((this as? ApiException)?.code) {
    null -> Problem.NETWORK
    ApiErrorCode.OUTSIDE_REGION -> Problem.OUTSIDE_REGION
    ApiErrorCode.NO_ROUTE -> Problem.NO_ROUTE
    ApiErrorCode.RATE_LIMITED -> Problem.BUSY
    else -> Problem.SERVER
}

class RouteOption(val planned: PlannedRoute, val closures: List<ClosureOnRoute>) {
    /** Full closures that the driver has to be told about before starting. */
    val blocking: Set<String> = planned.unavoidable.toSet() +
        closures.filter { it.closure.severity == Severity.CLOSED && it.coversRoad }.map { it.closure.id }

    val disruptions: Int = closures.count { it.closure.id !in blocking && it.closure.severity != Severity.INFO }
}

sealed interface Panel {
    data object Explore : Panel

    data class Search(
        val query: String = "",
        val results: List<Place> = emptyList(),
        val isLoading: Boolean = false,
        val problem: Problem? = null,
    ) : Panel

    data class PlaceDetails(val place: Place) : Panel

    data class ClosureDetails(val closure: Closure) : Panel

    data class Preview(
        val destination: Place,
        val routes: List<RouteOption> = emptyList(),
        val selected: Int = 0,
        val isWaitingForGps: Boolean = false,
        val problem: Problem? = null,
    ) : Panel
}

sealed interface MapStyle {
    data object Loading : MapStyle

    data object Failed : MapStyle

    data class Ready(val document: StyleDocument) : MapStyle
}

enum class ServerCheck { IDLE, CHECKING, CONNECTED, INVALID, UNREACHABLE }

class MapViewModel(private val services: Services) : ViewModel(), NavigationViewModel {
    val settings = services.settings
    val language = services.language
    val closures = services.closures.closures
    val trip = services.trips.trip
    val voiceStatus = services.voice.status

    private val _panel = MutableStateFlow<Panel>(Panel.Explore)
    val panel: StateFlow<Panel> = _panel.asStateFlow()

    private val _style = MutableStateFlow<MapStyle>(MapStyle.Loading)
    val style: StateFlow<MapStyle> = _style.asStateFlow()

    private val _serverCheck = MutableStateFlow(ServerCheck.IDLE)
    val serverCheck: StateFlow<ServerCheck> = _serverCheck.asStateFlow()

    private val hasLocationPermission = MutableStateFlow(services.gps.hasPermission())

    /** Stops GPS five seconds after the map leaves the screen, unless a trip is running. */
    @OptIn(ExperimentalCoroutinesApi::class)
    private val fix: StateFlow<Location?> = hasLocationPermission.flatMapLatest { granted ->
        flow {
            emit(null)
            if (granted) services.gps.locationUpdates().collect { emit(it) }
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(stopTimeoutMillis = 5_000), null)

    private val annotations = valhallaExtendedOSRMAnnotationPublisher()

    override val navigationUiState: StateFlow<NavigationUiState> =
        combine(services.trips.core.state, services.voice.observer.muteState, fix) { state, isMuted, fix ->
            val ui = NavigationUiState.fromFerrostar(state, isMuted, annotations.map(state))
            if (ui.isNavigating()) ui else ui.copy(location = fix?.toUserLocation())
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(stopTimeoutMillis = 5_000), NavigationUiState.empty())

    private val _cameraSources = MutableStateFlow<List<ClosureSource>>(emptyList())
    val cameraSources: StateFlow<List<ClosureSource>> = _cameraSources.asStateFlow()

    private var searchJob: Job? = null
    private var previewJob: Job? = null
    private var styleJob: Job? = null

    init {
        // If a trip was running when the screen was closed, there is nothing else to restore.
        services.voice.start()
    }

    fun onLocationPermissionChanged() {
        hasLocationPermission.value = services.gps.hasPermission()
    }

    fun locationProblem(): Problem? = when {
        !services.gps.hasPermission() -> Problem.GPS_PERMISSION
        !services.gps.isTurnedOn() -> Problem.GPS_OFF
        else -> null
    }

    fun loadStyle(name: String) {
        styleJob?.cancel()
        _style.value = MapStyle.Loading
        styleJob = viewModelScope.launch {
            _style.value = try {
                MapStyle.Ready(services.api.mapStyle(name, services.language))
            } catch (_: IOException) {
                MapStyle.Failed
            }
        }
    }

    /** For the page about the data. An older server has none. */
    fun loadCameraSources() {
        viewModelScope.launch {
            try {
                _cameraSources.value = services.api.cameraSources()
            } catch (_: IOException) {
                // The page shows the other sources, and asks again the next time it opens.
            }
        }
    }

    fun search(query: String, near: LatLng?) {
        searchJob?.cancel()
        val previous = (_panel.value as? Panel.Search) ?: Panel.Search()
        _panel.value = previous.copy(query = query, isLoading = query.isNotBlank(), problem = null)
        // Cancelling the last search also drops its answer if that arrives late.
        searchJob = viewModelScope.launch {
            delay(200.milliseconds)
            val answer = try {
                Panel.Search(query, services.api.search(query, near, services.language))
            } catch (e: IOException) {
                Panel.Search(query, problem = e.toProblem())
            }
            _panel.update { if (it is Panel.Search) answer else it }
        }
    }

    fun show(place: Place) = setPanel(Panel.PlaceDetails(place))

    fun showClosure(id: String) {
        closures.value.feed?.closure(id)?.let { setPanel(Panel.ClosureDetails(it)) }
    }

    /** Shows the pin at once, and its address when the server has found it. */
    fun dropPin(position: LatLng) {
        val pin = Place(id = "", name = "", label = "", kind = "", position = position)
        show(pin)
        searchJob = viewModelScope.launch {
            val found = try {
                services.api.reverse(position, services.language) ?: return@launch
            } catch (_: IOException) {
                return@launch
            }
            // Keep the exact spot that was pressed, not the middle of the building found there.
            _panel.update { if (it == Panel.PlaceDetails(pin)) Panel.PlaceDetails(found.copy(position = position)) else it }
        }
    }

    fun previewRoutes(destination: Place) {
        locationProblem()?.let {
            setPanel(Panel.Preview(destination, problem = it))
            return
        }
        setPanel(Panel.Preview(destination, isWaitingForGps = fix.value == null))
        services.voice.start()
        previewJob = viewModelScope.launch {
            val from = withTimeoutOrNull(60.seconds) { fix.filterNotNull().first() }
            if (from == null) {
                updatePreview { it.copy(isWaitingForGps = false, problem = Problem.GPS_NO_FIX) }
                return@launch
            }
            updatePreview { it.copy(isWaitingForGps = false) }
            try {
                val planned = services.planner.plan(from.toStart(), listOf(destination.position), alternates = 2)
                val feed = closures.value.feed
                val options = withContext(Dispatchers.Default) {
                    val active = feed?.closures.orEmpty().filter { it.isActive(Instant.now()) }
                    planned.map { RouteOption(it, it.line.match(active)) }
                }
                updatePreview { it.copy(routes = options) }
            } catch (e: IOException) {
                updatePreview { it.copy(problem = e.toProblem()) }
            }
        }
    }

    fun selectRoute(index: Int) = updatePreview { it.copy(selected = index) }

    fun startTrip(simulate: Boolean) {
        val preview = _panel.value as? Panel.Preview ?: return
        val option = preview.routes.getOrNull(preview.selected) ?: return
        setPanel(Panel.Explore)
        services.trips.start(option.planned, option.blocking, preview.destination, simulate)
    }

    /** One step back. From the routes, that is the place they lead to. */
    fun goBack() = setPanel((_panel.value as? Panel.Preview)?.let { Panel.PlaceDetails(it.destination) } ?: Panel.Explore)

    fun checkServer(text: String) {
        val address = Settings.parseServer(text)
        if (address == null) {
            _serverCheck.value = ServerCheck.INVALID
            return
        }
        _serverCheck.value = ServerCheck.CHECKING
        viewModelScope.launch {
            if (!isMapServer(address)) {
                _serverCheck.value = ServerCheck.UNREACHABLE
                return@launch
            }
            settings.setServer(address)
            settings.setWelcomed()
            _serverCheck.value = ServerCheck.CONNECTED
        }
    }

    fun resetServerCheck() {
        _serverCheck.value = ServerCheck.IDLE
    }

    private suspend fun isMapServer(address: ServerAddress): Boolean = try {
        MapApi(serverOnlyHttpClient { address }) { address }.isServerUp()
    } catch (_: IOException) {
        false
    }

    private fun setPanel(panel: Panel) {
        searchJob?.cancel()
        previewJob?.cancel()
        _panel.value = panel
    }

    private fun updatePreview(change: (Panel.Preview) -> Panel.Preview) =
        _panel.update { if (it is Panel.Preview) change(it) else it }

    override fun setDestination(destination: String?) = Unit

    override fun toggleMute() = with(services.voice.observer) { setMuted(!isMuted) }

    override fun stopNavigation() = services.trips.stop()
}

val Trip.isActive: Boolean get() = this is Trip.Active
