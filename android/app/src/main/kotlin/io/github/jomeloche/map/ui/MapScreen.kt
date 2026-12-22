package io.github.jomeloche.map.ui

import android.Manifest
import android.content.Intent
import android.os.Build
import android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.stadiamaps.ferrostar.composeui.config.NavigationViewComponentBuilder
import com.stadiamaps.ferrostar.composeui.config.withInstructionsView
import com.stadiamaps.ferrostar.composeui.config.withProgressView
import com.stadiamaps.ferrostar.composeui.runtime.KeepScreenOnDisposableEffect
import com.stadiamaps.ferrostar.composeui.views.components.InstructionsView
import com.stadiamaps.ferrostar.composeui.views.components.TripProgressView
import com.stadiamaps.ferrostar.core.boundingBox
import com.stadiamaps.ferrostar.maplibreui.NavigationMapClickResult
import com.stadiamaps.ferrostar.maplibreui.routeline.RouteOverlayBuilder
import com.stadiamaps.ferrostar.maplibreui.runtime.NavigationCameraMode
import com.stadiamaps.ferrostar.maplibreui.runtime.NavigationMapState
import com.stadiamaps.ferrostar.maplibreui.runtime.rememberNavigationMapState
import com.stadiamaps.ferrostar.maplibreui.views.DynamicallyOrientingNavigationView
import com.stadiamaps.ferrostar.ui.formatters.DistanceMeasurementSystem
import com.stadiamaps.ferrostar.ui.formatters.LocalizedDistanceFormatter
import io.github.jomeloche.map.MapStyle
import io.github.jomeloche.map.MapViewModel
import io.github.jomeloche.map.Panel
import io.github.jomeloche.map.Problem
import io.github.jomeloche.map.R
import io.github.jomeloche.map.core.LatLng
import io.github.jomeloche.map.isActive
import io.github.jomeloche.map.trip.Trip
import org.maplibre.compose.camera.CameraPosition
import org.maplibre.compose.map.MapOptions
import org.maplibre.compose.map.OrnamentOptions
import org.maplibre.compose.style.BaseStyle
import org.maplibre.spatialk.geojson.Position
import uniffi.ferrostar.ManeuverModifier
import uniffi.ferrostar.ManeuverType
import uniffi.ferrostar.VisualInstruction

/** Ontario and Quebec, shown until GPS says where the phone is. */
private val RegionView = CameraPosition(target = Position(longitude = -76.5, latitude = 46.0), zoom = 4.8)

@Composable
fun MapScreen(model: MapViewModel, onOpenSettings: () -> Unit) {
    val context = LocalContext.current
    val dark = isSystemInDarkTheme()
    val server by model.settings.server.collectAsStateWithLifecycle()
    val style by model.style.collectAsStateWithLifecycle()
    val panel by model.panel.collectAsStateWithLifecycle()
    val trip by model.trip.collectAsStateWithLifecycle()
    val closures by model.closures.collectAsStateWithLifecycle()
    val map = rememberNavigationMapState()

    LaunchedEffect(server, dark) { model.loadStyle(dark) }
    LaunchedEffect(Unit) {
        if (map.cameraState.position.target == Position(longitude = 0.0, latitude = 0.0)) {
            map.cameraState.position = RegionView
        }
    }
    var panelHeight by remember { mutableStateOf(0.dp) }
    FollowPanel(map, panel, panelHeight)
    if (trip.isActive) KeepScreenOnDisposableEffect()

    val askForLocation = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        model.onLocationPermissionChanged()
        (model.panel.value as? Panel.Preview)?.let { model.previewRoutes(it.destination) }
    }
    val solve = { problem: Problem? ->
        when (problem) {
            Problem.GPS_PERMISSION -> askForLocation.launch(
                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
            )

            Problem.GPS_OFF -> context.startActivity(Intent(ACTION_LOCATION_SOURCE_SETTINGS))
            else -> Unit
        }
    }

    BackHandler(enabled = panel != Panel.Explore && !trip.isActive) { model.goBack() }

    Box(Modifier.fillMaxSize()) {
        val ready = style as? MapStyle.Ready
        val overlay = MapOverlay(
            closures = closures.feed,
            pin = when (val shown = panel) {
                is Panel.PlaceDetails -> shown.place.position
                is Panel.Preview -> shown.destination.position
                else -> null
            },
            routes = (panel as? Panel.Preview)?.routes.orEmpty(),
            selectedRoute = (panel as? Panel.Preview)?.selected ?: 0,
            labelLayer = ready?.labelLayer,
        )
        DynamicallyOrientingNavigationView(
            modifier = Modifier.fillMaxSize(),
            // Never the library's default style, which comes from another server.
            baseStyle = ready?.let { BaseStyle.Uri(it.url) } ?: BaseStyle.Empty,
            navigationMapState = map,
            viewModel = model,
            views = navigationViews(model),
            routeOverlayBuilder = RouteOverlayBuilder { state -> ActiveRouteLayer(state, ready?.labelLayer) },
            onTapExit = model::stopNavigation,
            onMapLongClick = { point, _ ->
                if (!model.trip.value.isActive) model.dropPin(LatLng(point.lat, point.lng))
                NavigationMapClickResult.Consume
            },
            mapOptions = MapOptions(ornamentOptions = OrnamentOptions.AllDisabled),
            mapContent = { OverlayLayers(overlay, onClosureClick = model::showClosure, onRouteClick = model::selectRoute) },
        )

        if (!trip.isActive) {
            Column(Modifier.fillMaxSize().safeDrawingPadding(), verticalArrangement = Arrangement.SpaceBetween) {
                if (panel is Panel.Explore || panel is Panel.Search) {
                    SearchPanel(
                        panel = panel as? Panel.Search,
                        onQuery = { model.search(it, map.visibleCenter()) },
                        onPick = model::show,
                        onClose = model::goBack,
                        onOpenSettings = onOpenSettings,
                        modifier = Modifier.padding(12.dp),
                    )
                } else {
                    Box(Modifier)
                }
                if (panel !is Panel.Search) {
                    val density = LocalDensity.current
                    Column(Modifier.onSizeChanged { panelHeight = with(density) { it.height.toDp() } }) {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.Bottom,
                        ) {
                            Attribution(onOpenSettings)
                            FloatingActionButton(
                                onClick = {
                                    val problem = model.locationProblem()
                                    if (problem == null) map.recenter(isNavigating = false) else solve(problem)
                                },
                                containerColor = MaterialTheme.colorScheme.surface,
                                contentColor = MaterialTheme.colorScheme.primary,
                            ) {
                                Icon(painterResource(R.drawable.ic_locate), stringResource(R.string.my_location))
                            }
                        }
                        BottomPanel(
                            model = model,
                            panel = panel,
                            trip = trip,
                            isMapMissing = style is MapStyle.Failed,
                            areClosuresStale = closures.isStale,
                            onRetryMap = { model.loadStyle(dark) },
                            onSolve = solve,
                        )
                    }
                }
            }
        }
    }
}

private fun NavigationMapState.visibleCenter(): LatLng? = cameraState.position
    .takeIf { it.zoom >= 7 } // Further out, the middle of the screen says nothing about what is meant.
    ?.let { LatLng(it.target.latitude, it.target.longitude) }

/** Moves the map to what the panel is about. */
@Composable
private fun FollowPanel(map: NavigationMapState, panel: Panel, panelHeight: Dp) {
    val place = (panel as? Panel.PlaceDetails)?.place?.position
    LaunchedEffect(place) {
        if (place == null) return@LaunchedEffect
        map.cameraMode = NavigationCameraMode.FREE
        val zoom = map.cameraState.position.zoom.coerceIn(14.0, 17.0)
        map.cameraState.animateTo(CameraPosition(target = Position(longitude = place.lon, latitude = place.lat), zoom = zoom))
    }
    val routes = (panel as? Panel.Preview)?.routes.orEmpty()
    LaunchedEffect(routes, panelHeight) {
        routes.flatMap { it.planned.route.geometry }.boundingBox()?.let {
            map.showRouteOverview(it, PaddingValues(start = 48.dp, top = 96.dp, end = 48.dp, bottom = panelHeight + 32.dp))
        }
    }
}

@Composable
private fun Attribution(onClick: () -> Unit) {
    Text(
        stringResource(R.string.data_osm),
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.clickable(onClick = onClick).padding(vertical = 8.dp),
    )
}

/** Ferrostar's guidance, always in metres, with the speed limit and closures added. */
@Composable
private fun navigationViews(model: MapViewModel): NavigationViewComponentBuilder {
    val distances = LocalizedDistanceFormatter(distanceMeasurementSystemOverride = DistanceMeasurementSystem.SI)
    return NavigationViewComponentBuilder.Default()
        .withInstructionsView { modifier, state ->
            Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                state.visualInstruction?.let {
                    InstructionsView(
                        instructions = it.withArrivalAhead(stringResource(R.string.trip_destination_ahead)),
                        distanceFormatter = distances,
                        remainingSteps = state.remainingSteps,
                        distanceToNextManeuver = state.progress?.distanceToNextManeuver,
                    )
                }
                TripAlerts(model, isRecalculating = state.isCalculatingNewRoute == true)
                state.currentAnnotation?.speedLimit?.let { SpeedLimitSign(it) }
            }
        }
        .withProgressView { modifier, state, onExit ->
            Column(modifier.widthIn(max = 520.dp)) {
                Text(
                    stringResource(R.string.data_osm),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(start = 16.dp, bottom = 4.dp),
                )
                state.progress?.let {
                    TripProgressView(progress = it, distanceFormatter = distances, onTapExit = onExit)
                }
            }
        }
}

/**
 * The routing engine says "You have arrived" for the whole last stretch when it does not know which
 * side of the road the destination is on.
 */
private fun VisualInstruction.withArrivalAhead(text: String): VisualInstruction {
    val hasSide = primaryContent.maneuverModifier.let { it == ManeuverModifier.LEFT || it == ManeuverModifier.RIGHT }
    if (primaryContent.maneuverType != ManeuverType.ARRIVE || hasSide) return this
    return copy(primaryContent = primaryContent.copy(text = text, maneuverModifier = ManeuverModifier.STRAIGHT))
}

/** The permission is asked for when a trip starts, because that is when there is something to show. */
@Composable
fun rememberStartWithNotification(onStart: (simulate: Boolean) -> Unit): (Boolean) -> Unit {
    val simulated = remember { booleanArrayOf(false) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { onStart(simulated[0]) }
    return { simulate ->
        simulated[0] = simulate
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // Returns at once when it was already answered.
            ask.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            onStart(simulate)
        }
    }
}
