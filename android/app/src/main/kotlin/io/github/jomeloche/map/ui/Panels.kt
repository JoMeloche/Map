package io.github.jomeloche.map.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.text.format.DateFormat
import android.view.inputmethod.EditorInfo
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.InterceptPlatformTextInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.PlatformTextInputMethodRequest
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.stadiamaps.ferrostar.core.measurement.MeasurementSpeed
import com.stadiamaps.ferrostar.core.measurement.MeasurementSpeedUnit
import io.github.jomeloche.map.BuildConfig
import io.github.jomeloche.map.MapViewModel
import io.github.jomeloche.map.Panel
import io.github.jomeloche.map.Problem
import io.github.jomeloche.map.R
import io.github.jomeloche.map.RouteOption
import io.github.jomeloche.map.core.CameraAhead
import io.github.jomeloche.map.core.Closure
import io.github.jomeloche.map.core.ClosureAhead
import io.github.jomeloche.map.core.ClosureSource
import io.github.jomeloche.map.core.Place
import io.github.jomeloche.map.core.formatDistance
import io.github.jomeloche.map.core.formatDuration
import io.github.jomeloche.map.trip.Trip
import io.github.jomeloche.map.trip.TripNotice
import io.github.jomeloche.map.trip.VoiceStatus
import io.github.jomeloche.map.trip.text
import java.text.NumberFormat
import java.util.Date
import kotlin.math.roundToInt


@Composable
private fun currentLocale() = LocalConfiguration.current.locales[0]

/** Tells the keyboard not to learn from, or sync, what is typed here. */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun PrivateKeyboard(content: @Composable () -> Unit) {
    InterceptPlatformTextInput(
        interceptor = { request, next ->
            next.startInputMethod(
                PlatformTextInputMethodRequest { info ->
                    request.createInputConnection(info).also {
                        info.imeOptions = info.imeOptions or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
                    }
                },
            )
        },
        content = content,
    )
}

@Composable
fun SearchPanel(
    panel: Panel.Search?,
    onQuery: (String) -> Unit,
    onPick: (Place) -> Unit,
    onClose: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = LocalPalette.current.searchShape,
        shadowElevation = 6.dp,
    ) {
        if (panel == null) {
            Row(
                Modifier.clickable { onQuery("") }.heightIn(min = 56.dp).padding(start = 20.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Icon(painterResource(R.drawable.ic_search), contentDescription = null)
                Text(
                    stringResource(R.string.search_hint),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = onOpenSettings) {
                    Icon(painterResource(R.drawable.ic_menu), stringResource(R.string.settings))
                }
            }
        } else {
            Column {
                SearchField(panel.query, onQuery, onClose)
                if (panel.isLoading) LinearProgressIndicator(Modifier.fillMaxWidth())
                when {
                    panel.problem != null -> Message(stringResource(panel.problem.text))
                    !panel.isLoading && panel.results.isEmpty() && panel.query.trim().length > 1 ->
                        Message(stringResource(R.string.search_nothing))
                }
                LazyColumn(Modifier.heightIn(max = 420.dp)) {
                    items(panel.results) { place ->
                        Column(Modifier.fillMaxWidth().clickable { onPick(place) }.padding(horizontal = 20.dp, vertical = 12.dp)) {
                            Text(place.name, style = MaterialTheme.typography.bodyLarge)
                            if (place.label.isNotEmpty()) Detail(place.label)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SearchField(query: String, onQuery: (String) -> Unit, onClose: () -> Unit) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    PrivateKeyboard {
        TextField(
            value = query,
            onValueChange = onQuery,
            placeholder = { Text(stringResource(R.string.search_hint)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            leadingIcon = {
                IconButton(onClick = onClose) {
                    Icon(painterResource(R.drawable.ic_back), stringResource(R.string.back))
                }
            },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = { onQuery("") }) {
                        Icon(painterResource(R.drawable.ic_close), stringResource(R.string.clear_search))
                    }
                }
            },
            colors = TextFieldDefaults.colors(
                focusedContainerColor = Color.Transparent,
                unfocusedContainerColor = Color.Transparent,
                focusedIndicatorColor = Color.Transparent,
                unfocusedIndicatorColor = Color.Transparent,
            ),
            modifier = Modifier.fillMaxWidth().focusRequester(focus),
        )
    }
}

@Composable
fun BottomPanel(
    model: MapViewModel,
    panel: Panel,
    trip: Trip,
    isMapMissing: Boolean,
    areClosuresStale: Boolean,
    onRetryMap: () -> Unit,
    onSolve: (Problem) -> Unit,
) {
    val closures by model.closures.collectAsStateWithLifecycle()
    val voice by model.voiceStatus.collectAsStateWithLifecycle()
    when {
        trip is Trip.Arrived -> Sheet {
            Text(stringResource(R.string.trip_arrived), style = MaterialTheme.typography.titleLarge)
            Detail(trip.destination.title())
            MainButton(onClick = model::stopNavigation, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.trip_done))
            }
        }

        panel is Panel.PlaceDetails -> Sheet {
            Heading(panel.place.title(), onClose = model::goBack)
            if (panel.place.label.isNotEmpty()) Detail(panel.place.label)
            panel.place.plugs?.let { Detail(stringResource(R.string.place_plugs, it)) }
            panel.place.powerKw?.let {
                Detail(stringResource(R.string.place_power, NumberFormat.getInstance(currentLocale()).format(it)))
            }
            if (panel.place.isParkAndRide) Detail(stringResource(R.string.place_park_ride))
            MainButton(onClick = { model.previewRoutes(panel.place) }, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.directions))
            }
        }

        panel is Panel.ClosureDetails -> Sheet {
            ClosureText(panel.closure, closures.feed?.source(panel.closure.sourceId), onClose = model::goBack)
        }

        // The button stays in view however many routes there are.
        panel is Panel.Preview -> Sheet(
            footer = if (panel.routes.isEmpty()) null else ({ StartButtons(model::startTrip) }),
        ) {
            Heading(panel.destination.title(), onClose = model::goBack)
            RoutePreview(
                panel = panel,
                voice = voice,
                onSelect = model::selectRoute,
                onRetry = { model.previewRoutes(panel.destination) },
                onSolve = onSolve,
            )
        }

        isMapMissing -> Sheet {
            Text(stringResource(R.string.error_network), style = MaterialTheme.typography.titleMedium)
            MainButton(onClick = onRetryMap) { Text(stringResource(R.string.retry)) }
        }

        areClosuresStale -> Sheet { Detail(stringResource(R.string.closures_stale)) }
    }
}

@Composable
private fun Sheet(footer: (@Composable () -> Unit)? = null, content: @Composable () -> Unit) {
    // At most half of the screen, so that the map above stays useful.
    val maxHeight = (LocalConfiguration.current.screenHeightDp * 0.5f).dp
    Surface(Modifier.fillMaxWidth(), shape = LocalPalette.current.sheetShape, shadowElevation = 12.dp) {
        Column(Modifier.heightIn(max = maxHeight).padding(horizontal = 20.dp)) {
            Column(
                Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())
                    .padding(top = 20.dp, bottom = if (footer == null) 16.dp else 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) { content() }
            footer?.let { Box(Modifier.padding(bottom = 16.dp)) { it() } }
        }
    }
}

@Composable
private fun Heading(text: String, onClose: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(
            text,
            style = MaterialTheme.typography.titleLarge,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        IconButton(onClick = onClose) {
            Icon(painterResource(R.drawable.ic_close), stringResource(R.string.close))
        }
    }
}

@Composable
private fun Detail(text: String) =
    Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)

@Composable
private fun Message(text: String) = Text(
    text,
    color = MaterialTheme.colorScheme.onSurfaceVariant,
    modifier = Modifier.padding(horizontal = 20.dp, vertical = 16.dp),
)

@Composable
private fun Place.title(): String = name.ifEmpty { stringResource(R.string.place_dropped_pin) }

@Composable
fun RoutePreview(
    panel: Panel.Preview,
    voice: VoiceStatus,
    onSelect: (Int) -> Unit,
    onRetry: () -> Unit,
    onSolve: (Problem) -> Unit,
) {
    val context = LocalContext.current
    if (panel.problem != null) {
        Text(stringResource(panel.problem.text))
        when (panel.problem) {
            Problem.GPS_PERMISSION -> MainButton(onClick = { onSolve(panel.problem) }) {
                Text(stringResource(R.string.allow_location))
            }

            Problem.GPS_OFF -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                MainButton(onClick = { onSolve(panel.problem) }) { Text(stringResource(R.string.open_location_settings)) }
                OtherButton(onClick = onRetry) { Text(stringResource(R.string.retry)) }
            }

            Problem.OUTSIDE_REGION, Problem.NO_ROUTE -> Unit
            else -> MainButton(onClick = onRetry) { Text(stringResource(R.string.retry)) }
        }
        return
    }
    if (panel.routes.isEmpty()) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            CircularProgressIndicator(Modifier.size(28.dp))
            Text(stringResource(if (panel.isWaitingForGps) R.string.route_waiting_gps else R.string.route_searching))
        }
        return
    }

    panel.routes.forEachIndexed { index, option ->
        RouteCard(option, isSelected = index == panel.selected, onClick = { onSelect(index) })
    }
    Detail(stringResource(R.string.route_no_traffic))
    if (voice == VoiceStatus.NO_OFFLINE_VOICE) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) { Detail(stringResource(R.string.voice_missing)) }
            TextButton(onClick = { context.openVoiceSettings() }) { Text(stringResource(R.string.voice_settings)) }
        }
    }
}

@Composable
private fun StartButtons(onStart: (simulate: Boolean) -> Unit) {
    val start = rememberStartWithNotification(onStart)
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        MainButton(onClick = { start(false) }, modifier = Modifier.weight(1f)) { Text(stringResource(R.string.route_start)) }
        if (BuildConfig.DEBUG) {
            OtherButton(onClick = { start(true) }) { Text(stringResource(R.string.route_simulate)) }
        }
    }
}

@Composable
private fun RouteCard(option: RouteOption, isSelected: Boolean, onClick: () -> Unit) {
    val context = LocalContext.current
    val summary = option.planned.summary
    val arrival = remember(option) {
        DateFormat.getTimeFormat(context).format(Date(System.currentTimeMillis() + (summary.durationSeconds * 1000).toLong()))
    }
    Surface(
        selected = isSelected,
        onClick = onClick,
        shape = LocalPalette.current.cardShape,
        color = if (isSelected) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface,
        border = if (isSelected) null else BorderStroke(1.dp, MaterialTheme.colorScheme.surfaceVariant),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(formatDuration(summary.durationSeconds), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text(formatDistance(summary.distanceMeters, currentLocale()))
            }
            if (summary.roads.isNotEmpty()) Detail(stringResource(R.string.route_via, summary.roads))
            Detail(stringResource(R.string.route_arrives, arrival))
            if (option.planned.avoidedCount > 0) Detail(stringResource(R.string.route_avoids))
            if (option.blocking.isNotEmpty()) {
                val count = option.blocking.size
                Warning(pluralStringResource(R.plurals.route_closed_ahead, count, count), LocalPalette.current.closed)
            }
            if (option.disruptions > 0) {
                Warning(pluralStringResource(R.plurals.route_disruptions, option.disruptions, option.disruptions), LocalPalette.current.partial)
            }
        }
    }
}

@Composable
private fun Warning(text: String, color: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(painterResource(R.drawable.ic_warning), contentDescription = null, tint = color, modifier = Modifier.size(18.dp))
        Text(text, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun ClosureText(closure: Closure, source: ClosureSource?, onClose: () -> Unit) {
    val context = LocalContext.current
    Heading(listOfNotNull(closure.road, closure.title).filter { it.isNotBlank() }.joinToString(": "), onClose)
    Warning(stringResource(closure.severity.text), closure.severity.color)
    if (closure.description.isNotBlank()) Text(closure.description)
    closure.endsAt?.let {
        val date = Date.from(it)
        val text = "${DateFormat.getMediumDateFormat(context).format(date)}, ${DateFormat.getTimeFormat(context).format(date)}"
        Detail(stringResource(R.string.closure_until, text))
    }
    HorizontalDivider()
    Detail(closure.sourceLine(context, source))
}

/** Closures and route changes, under the next turn. */
@Composable
fun TripAlerts(model: MapViewModel, isRecalculating: Boolean) {
    val trip by model.trip.collectAsStateWithLifecycle()
    val closures by model.closures.collectAsStateWithLifecycle()
    val active = trip as? Trip.Active ?: return
    TripAlerts(active, isRecalculating) { closures.feed?.source(it) }
}

@Composable
fun TripAlerts(trip: Trip.Active, isRecalculating: Boolean, source: (String) -> ClosureSource?) {
    when {
        isRecalculating -> Banner(stringResource(R.string.trip_recalculating), null, LocalPalette.current.info)
        trip.notice == TripNotice.REROUTED -> Banner(stringResource(R.string.trip_rerouted), null, LocalPalette.current.pin)
        trip.notice == TripNotice.NO_WAY_AROUND ->
            Banner(stringResource(R.string.trip_no_way_around), null, LocalPalette.current.closed)
    }
    trip.cameraAhead?.let { CameraBanner(it) }
    trip.closureAhead?.let { ClosureBanner(it, source(it.closure.sourceId)) }
}

@Composable
private fun CameraBanner(ahead: CameraAhead) {
    val distance = formatDistance(ahead.distanceMeters, currentLocale())
    Banner(
        title = stringResource(ahead.camera.kind.text),
        detail = listOf(distance, ahead.camera.name).filter { it.isNotBlank() }.joinToString(" · "),
        color = LocalPalette.current.info,
        icon = R.drawable.ic_camera,
        // The distance changes every second, and a screen reader would read it each time.
        isAnnounced = false,
    )
}

@Composable
private fun ClosureBanner(ahead: ClosureAhead, source: ClosureSource?) {
    val context = LocalContext.current
    val what = stringResource(ahead.closure.severity.text)
    val title = if (ahead.distanceMeters < 50) {
        stringResource(R.string.trip_closure_here, what)
    } else {
        stringResource(R.string.trip_closure_in, what, formatDistance(ahead.distanceMeters, currentLocale()))
    }
    val detail = if (ahead.coversRoad) "" else stringResource(R.string.closure_near) + ". "
    Banner(title, detail + ahead.closure.sourceLine(context, source), ahead.closure.severity.color)
}

@Composable
private fun Banner(title: String, detail: String?, color: Color, icon: Int = R.drawable.ic_warning, isAnnounced: Boolean = true) {
    Surface(
        shape = LocalPalette.current.cardShape,
        shadowElevation = 6.dp,
        modifier = Modifier.fillMaxWidth().semantics { if (isAnnounced) liveRegion = LiveRegionMode.Polite },
    ) {
        Row(Modifier.padding(14.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(36.dp).background(color, CircleShape), contentAlignment = Alignment.Center) {
                Icon(painterResource(icon), contentDescription = null, tint = LocalPalette.current.signEdge, modifier = Modifier.size(20.dp))
            }
            Column {
                Text(title, style = MaterialTheme.typography.titleMedium)
                if (!detail.isNullOrBlank()) Detail(detail)
            }
        }
    }
}

/** Looks like the sign on the road in Ontario and Quebec. Ferrostar has US and European ones. */
@Composable
fun SpeedLimitSign(limit: MeasurementSpeed) {
    val value = limit.value(MeasurementSpeedUnit.KilometersPerHour).roundToInt()
    val description = stringResource(R.string.speed_limit, value)
    Column(
        Modifier.clearAndSetSemantics { contentDescription = description }
            .background(Color.White, RoundedCornerShape(6.dp))
            .border(2.dp, Color.Black, RoundedCornerShape(6.dp))
            .padding(horizontal = 8.dp, vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(stringResource(R.string.speed_limit_sign), color = Color.Black, fontSize = 9.sp, lineHeight = 11.sp, fontWeight = FontWeight.Bold)
        Text("$value", color = Color.Black, fontSize = 26.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold)
    }
}

private fun Context.openVoiceSettings() {
    try {
        startActivity(Intent("com.android.settings.TTS_SETTINGS"))
    } catch (_: ActivityNotFoundException) {
        startActivity(Intent(android.provider.Settings.ACTION_SETTINGS))
    }
}
