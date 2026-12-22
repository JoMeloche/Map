package io.github.jomeloche.map.trip

import android.content.Context
import android.util.Log
import androidx.annotation.StringRes
import com.stadiamaps.ferrostar.composeui.notification.DefaultForegroundNotificationBuilder
import com.stadiamaps.ferrostar.core.AlternativeRouteProcessor
import com.stadiamaps.ferrostar.core.CustomRouteProvider
import com.stadiamaps.ferrostar.core.FerrostarCore
import com.stadiamaps.ferrostar.core.http.OkHttpClientProvider
import com.stadiamaps.ferrostar.core.location.NavigationLocationProvider
import com.stadiamaps.ferrostar.core.location.SimulatedLocationProvider
import com.stadiamaps.ferrostar.core.service.FerrostarForegroundServiceManager
import com.stadiamaps.ferrostar.ui.formatters.DistanceMeasurementSystem
import com.stadiamaps.ferrostar.ui.formatters.LocalizedDistanceFormatter
import io.github.jomeloche.map.R
import io.github.jomeloche.map.core.ApiErrorCode
import io.github.jomeloche.map.core.ApiException
import io.github.jomeloche.map.core.CameraAhead
import io.github.jomeloche.map.core.CameraKind
import io.github.jomeloche.map.core.CameraWatch
import io.github.jomeloche.map.core.ClosureAhead
import io.github.jomeloche.map.core.ClosureWatch
import io.github.jomeloche.map.core.Place
import io.github.jomeloche.map.core.Severity
import io.github.jomeloche.map.core.serverOnlyHttpClient
import java.io.IOException
import java.time.Instant
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import uniffi.ferrostar.CourseFiltering
import uniffi.ferrostar.NavigationControllerConfig
import uniffi.ferrostar.Route
import uniffi.ferrostar.RouteDeviationTracking
import uniffi.ferrostar.TripState
import uniffi.ferrostar.WaypointAdvanceMode
import uniffi.ferrostar.stepAdvanceDistanceEntryAndExit
import uniffi.ferrostar.stepAdvanceDistanceToEndOfStep

@get:StringRes
val CameraKind.text: Int
    get() = when (this) {
        CameraKind.RED_LIGHT -> R.string.camera_red_light
        CameraKind.SPEED -> R.string.camera_speed
        CameraKind.SPEED_AND_RED_LIGHT -> R.string.camera_speed_and_red_light
        CameraKind.MOBILE_SPEED -> R.string.camera_mobile_speed
    }

enum class TripNotice { REROUTED, NO_WAY_AROUND }

sealed interface Trip {
    data object None : Trip

    data class Active(
        val destination: Place,
        val closureAhead: ClosureAhead? = null,
        val cameraAhead: CameraAhead? = null,
        val notice: TripNotice? = null,
    ) : Trip

    data class Arrived(val destination: Place) : Trip
}

/** Runs one trip at a time: guidance, rerouting when off course, and closures on the road ahead. */
class TripManager(
    private val context: Context,
    private val scope: CoroutineScope,
    private val planner: RoutePlanner,
    private val closures: ClosureRepository,
    gps: GpsLocationProvider,
    private val voice: OfflineVoice,
    private val cameraAlerts: StateFlow<Boolean>,
) {
    private val location = NavigationLocationProvider(gps, SimulatedLocationProvider())

    /** The routes from the last off-course request, so that [followReroute] can find its details. */
    @Volatile private var offered: List<PlannedRoute> = emptyList()

    val core = FerrostarCore(
        customRouteProvider = CustomRouteProvider { from, stops ->
            offered = planner.plan(from.toStart(), stops.map { it.coordinate.toLatLng() }, alternates = 0)
            offered.map { it.route }
        },
        // Never used, because the route provider above does its own requests. Refuses every host.
        httpClient = OkHttpClientProvider(serverOnlyHttpClient { null }),
        locationProvider = location,
        navigationControllerConfig = NavigationControllerConfig(
            waypointAdvance = WaypointAdvanceMode.WaypointWithinRange(100.0),
            stepAdvanceCondition = stepAdvanceDistanceEntryAndExit(30u, 5u, 32u),
            arrivalStepAdvanceCondition = stepAdvanceDistanceToEndOfStep(30u, 32u),
            routeDeviationTracking = RouteDeviationTracking.StaticThreshold(25u, 50.0),
            snappedLocationCourseFiltering = CourseFiltering.SNAP_TO_ROUTE,
        ),
        foregroundServiceManager = FerrostarForegroundServiceManager(
            context,
            DefaultForegroundNotificationBuilder(
                context,
                distanceFormatter = LocalizedDistanceFormatter(distanceMeasurementSystemOverride = DistanceMeasurementSystem.SI),
            ),
        ),
    ).apply {
        spokenInstructionObserver = voice.observer
        alternativeRouteProcessor = AlternativeRouteProcessor { _, routes ->
            routes.firstOrNull()?.let { route -> scope.launch { followReroute(route) } }
        }
    }

    private val _trip = MutableStateFlow<Trip>(Trip.None)
    val trip: StateFlow<Trip> = _trip.asStateFlow()

    private lateinit var current: PlannedRoute
    private lateinit var watch: ClosureWatch
    private var cameras = CameraWatch(emptyList())
    private val knownClosures = mutableSetOf<String>()
    private val announced = mutableSetOf<String>()

    private var tripJob: Job? = null
    private var detourJob: Job? = null
    private var noticeJob: Job? = null

    /** [known] are the full closures the user saw on this route and accepted. */
    fun start(route: PlannedRoute, known: Collection<String>, destination: Place, simulate: Boolean) {
        stop()
        if (simulate) location.enableSimulationOn(route.route) else location.disableSimulation()
        voice.start()
        knownClosures += known
        announced.clear()
        cameras = CameraWatch(emptyList())
        setRoute(route)
        core.startNavigation(route.route)
        _trip.value = Trip.Active(destination)

        tripJob = scope.launch {
            combine(core.state, closures.closures, ::Pair).conflate().collect { (state, closures) ->
                when (val tripState = state.tripState) {
                    is TripState.Navigating -> {
                        watchCameras(tripState)
                        onProgress(tripState, closures)
                    }
                    is TripState.Complete -> onArrived()
                    // The user pressed Stop in the notification.
                    is TripState.Idle -> stop()
                }
            }
        }
    }

    fun stop() {
        _trip.value = Trip.None
        endTrip()
    }

    private fun onArrived() {
        (_trip.value as? Trip.Active)?.let { _trip.value = Trip.Arrived(it.destination) }
        endTrip()
    }

    private fun endTrip() {
        core.stopNavigation()
        location.disableSimulation()
        knownClosures.clear()
        offered = emptyList()
        noticeJob?.cancel()
        detourJob?.cancel()
        tripJob?.cancel()
    }

    private fun setRoute(route: PlannedRoute) {
        knownClosures += route.unavoidable
        current = route
        watch = ClosureWatch(route.line, knownClosures)
        cameras = CameraWatch(route.summary.cameras, cameras.announced)
    }

    private fun switchTo(route: PlannedRoute) {
        setRoute(route)
        if (location.isSimulating.value) location.enableSimulationOn(route.route)
        core.replaceRoute(route.route)
        // Until the next position, this is about the old route.
        _trip.update { if (it is Trip.Active) it.copy(closureAhead = null, cameraAhead = null) else it }
    }

    private fun followReroute(route: Route) {
        if (_trip.value !is Trip.Active) return
        val planned = offered.firstOrNull { it.route === route } ?: return
        detourJob?.cancel()
        switchTo(planned)
    }

    private fun watchCameras(state: TripState.Navigating) {
        val status = cameras.update(
            traveledMeters = current.summary.distanceMeters - state.progress.distanceRemaining,
            speed = state.userLocation.speed?.value,
            now = Instant.now(),
        )
        val isOn = cameraAlerts.value
        _trip.update { if (it is Trip.Active) it.copy(cameraAhead = status.next.takeIf { isOn }) else it }
        // The voice finishes a turn instruction first, and says nothing when it is muted.
        if (isOn) status.toAnnounce?.let { voice.say(context.getString(it.kind.text)) }
    }

    private suspend fun onProgress(state: TripState.Navigating, closures: Closures) {
        val feed = closures.feed ?: return
        val watch = watch
        val total = current.route.distance
        val share = if (total > 0) 1 - state.progress.distanceRemaining / total else 0.0
        val traveled = current.line.lengthMeters * share.coerceIn(0.0, 1.0)

        // The first match of a long route against every closure is too slow for the main thread.
        val status = withContext(Dispatchers.Default) { watch.update(feed, traveled, Instant.now()) }

        _trip.update { if (it is Trip.Active) it.copy(closureAhead = status.next) else it }
        status.next?.let(::announce)
        if (status.shouldReroute) {
            // Don't ask again for the same closure, whatever the server answers.
            knownClosures += watch.handledIds
            detour()
        }
    }

    private fun announce(ahead: ClosureAhead) {
        if (ahead.closure.severity != Severity.CLOSED || !ahead.coversRoad || !announced.add(ahead.closure.id)) return
        voice.say(context.getString(R.string.say_closure_ahead))
    }

    /** Looks for a way around a closure that appeared during the trip. */
    private fun detour() {
        detourJob?.cancel()
        detourJob = scope.launch {
            while (true) {
                val state = core.state.value.tripState as? TripState.Navigating ?: return@launch
                try {
                    val stops = state.remainingWaypoints.map { it.coordinate.toLatLng() }
                    val planned = planner.plan(state.userLocation.toStart(), stops, alternates = 0).first()
                    val blocked = planned.unavoidable.any { it in watch.handledIds }
                    switchTo(planned)
                    show(if (blocked) TripNotice.NO_WAY_AROUND else TripNotice.REROUTED)
                    return@launch
                } catch (e: IOException) {
                    if (e is ApiException && e.code == ApiErrorCode.NO_ROUTE) {
                        show(TripNotice.NO_WAY_AROUND)
                        return@launch
                    }
                    Log.w(TAG, "No detour yet, trying again: ${e.javaClass.simpleName}")
                    delay(15.seconds)
                }
            }
        }
    }

    private fun show(notice: TripNotice) {
        _trip.update { if (it is Trip.Active) it.copy(notice = notice) else it }
        if (notice == TripNotice.REROUTED) voice.say(context.getString(R.string.trip_rerouted))
        noticeJob?.cancel()
        noticeJob = scope.launch {
            delay(12.seconds)
            _trip.update { if (it is Trip.Active) it.copy(notice = null) else it }
        }
    }

    private companion object {
        const val TAG = "TripManager"
    }
}
