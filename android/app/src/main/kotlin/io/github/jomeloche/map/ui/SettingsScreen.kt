package io.github.jomeloche.map.ui

import android.content.Intent
import android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS
import androidx.annotation.StringRes
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.jomeloche.map.Appearance
import io.github.jomeloche.map.MapViewModel
import io.github.jomeloche.map.R
import io.github.jomeloche.map.ServerCheck
import io.github.jomeloche.map.core.ClosureSource
import io.github.jomeloche.map.core.MarkerKind
import io.github.jomeloche.map.core.Themes

@Composable
fun WelcomeScreen(model: MapViewModel) {
    Surface(Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp, Alignment.CenterVertically),
        ) {
            Text(stringResource(R.string.welcome_title), style = MaterialTheme.typography.headlineMedium)
            Text(stringResource(R.string.welcome_body), style = MaterialTheme.typography.bodyLarge)
            ServerForm(model, button = stringResource(R.string.welcome_continue))
        }
    }
}

@Composable
fun SettingsScreen(model: MapViewModel, onClose: () -> Unit) {
    val context = LocalContext.current
    val route by model.settings.route.collectAsStateWithLifecycle()
    val closures by model.closures.collectAsStateWithLifecycle()
    val cameraAlerts by model.settings.cameraAlerts.collectAsStateWithLifecycle()
    val cameraSources by model.cameraSources.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { model.loadCameraSources() }

    Surface(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().safeDrawingPadding()) {
            Row(Modifier.padding(4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onClose) { Icon(painterResource(R.drawable.ic_back), stringResource(R.string.back)) }
                Text(stringResource(R.string.settings), style = MaterialTheme.typography.titleLarge)
            }
            Column(
                Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                LookOptions(model)
                HorizontalDivider()

                Title(R.string.avoid_title)
                Option(R.string.avoid_tolls, route.avoidTolls) { model.settings.setRoute(route.copy(avoidTolls = it)) }
                Option(R.string.avoid_highways, route.avoidHighways) { model.settings.setRoute(route.copy(avoidHighways = it)) }
                Option(R.string.avoid_ferries, route.avoidFerries) { model.settings.setRoute(route.copy(avoidFerries = it)) }
                HorizontalDivider()

                Title(R.string.driving_title)
                Option(R.string.camera_alerts, cameraAlerts, onChange = model.settings::setCameraAlerts)
                Text(
                    stringResource(R.string.camera_alerts_detail),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                HorizontalDivider()

                Title(R.string.server_title)
                ServerForm(model, button = stringResource(R.string.server_save))
                HorizontalDivider()

                Title(R.string.privacy_title)
                Text(stringResource(R.string.privacy_app))
                Text(stringResource(R.string.privacy_server))
                Text(stringResource(R.string.privacy_voice))
                Text(stringResource(R.string.privacy_android))
                OtherButton(onClick = { context.startActivity(Intent(ACTION_LOCATION_SOURCE_SETTINGS)) }) {
                    Text(stringResource(R.string.open_location_settings))
                }
                HorizontalDivider()

                Title(R.string.data_title)
                Text(stringResource(R.string.data_warning))
                SourceText(stringResource(R.string.data_osm), stringResource(R.string.data_osm_detail), null)
                closures.feed?.sources.orEmpty().forEach { SourceText(it.name, it.attribution, it.state()) }
                if (cameraSources.isNotEmpty()) {
                    Text(stringResource(R.string.data_cameras), style = MaterialTheme.typography.titleSmall)
                    cameraSources.forEach { SourceText(it.name, it.attribution, it.state()) }
                }
            }
        }
    }
}

@Composable
private fun LookOptions(model: MapViewModel) {
    val look by model.settings.look.collectAsStateWithLifecycle()
    val palette = LocalPalette.current

    Title(R.string.theme_title)
    Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Themes.shared.all.forEach { theme ->
            ThemeCard(
                name = theme.name[model.language],
                colors = remember(theme, palette.isDark) { palette(theme, palette.isDark) },
                isSelected = theme.id == look.theme.id,
                onClick = { model.settings.setLook(look.copy(theme = theme)) },
                modifier = Modifier.weight(1f),
            )
        }
    }

    Title(R.string.appearance_title)
    Column(Modifier.selectableGroup()) {
        Appearance.entries.forEach { appearance ->
            val isSelected = appearance == look.appearance
            Row(
                Modifier.fillMaxWidth()
                    .selectable(isSelected, role = Role.RadioButton) { model.settings.setLook(look.copy(appearance = appearance)) }
                    .padding(vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                RadioButton(selected = isSelected, onClick = null)
                Text(stringResource(appearance.text))
            }
        }
    }
    HorizontalDivider()

    Title(R.string.markers_title)
    Text(
        stringResource(R.string.markers_detail),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    Themes.shared.markerGroups.forEach { group ->
        val kinds = Themes.shared.markers.filter { it.group == group.id }
        MarkerGroupOptions(group.name[model.language], shownCount = kinds.count { it.id in look.markers }) {
            kinds.forEach { kind ->
                Option(kind.name[model.language], kind.id in look.markers, icon = { MarkerSign(kind) }) { isOn ->
                    val markers = if (isOn) look.markers + kind.id else look.markers - kind.id
                    model.settings.setLook(look.copy(markers = markers))
                }
            }
        }
    }
}

@Composable
private fun MarkerGroupOptions(name: String, shownCount: Int, options: @Composable () -> Unit) {
    var isOpen by rememberSaveable { mutableStateOf(false) }
    Column {
        Row(
            Modifier.fillMaxWidth()
                .clickable { isOpen = !isOpen }
                .semantics { if (isOpen) collapse { isOpen = false; true } else expand { isOpen = true; true } }
                .padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(name, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
            if (shownCount > 0) {
                Text(
                    pluralStringResource(R.plurals.markers_shown, shownCount, shownCount),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Icon(painterResource(R.drawable.ic_expand), contentDescription = null, Modifier.rotate(if (isOpen) 180f else 0f))
        }
        if (isOpen) options()
    }
}

/** Looks like the marker on the map. */
@Composable
private fun MarkerSign(kind: MarkerKind) {
    val palette = LocalPalette.current
    val background = palette.markers[kind.id] ?: MaterialTheme.colorScheme.primary
    val path = remember(kind) { PathParser().parsePathString(kind.sign).toPath() }
    Canvas(Modifier.size(28.dp).background(background, CircleShape).padding(5.dp)) {
        scale(size.width / 24f, pivot = Offset.Zero) {
            drawPath(path, palette.markerSign, style = Stroke(width = 2.3f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

@get:StringRes
private val Appearance.text: Int
    get() = when (this) {
        Appearance.DEVICE -> R.string.appearance_device
        Appearance.LIGHT -> R.string.appearance_light
        Appearance.DARK -> R.string.appearance_dark
    }

/** A small picture of the theme: a route over its land, above its panel. */
@Composable
private fun ThemeCard(name: String, colors: Palette, isSelected: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val scheme = MaterialTheme.colorScheme
    Column(
        modifier.clip(LocalPalette.current.cardShape)
            .border(if (isSelected) 3.dp else 1.dp, if (isSelected) scheme.primary else scheme.outline, LocalPalette.current.cardShape)
            .selectable(isSelected, role = Role.RadioButton, onClick = onClick)
            .padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Canvas(Modifier.fillMaxWidth().height(64.dp).clip(colors.cardShape)) {
            drawRect(colors.land)
            val from = Offset(size.width * 0.15f, size.height * 0.55f)
            val to = Offset(size.width * 0.8f, size.height * 0.2f)
            drawLine(colors.routeEdge, from, to, strokeWidth = 9.dp.toPx(), cap = StrokeCap.Round)
            drawLine(colors.route, from, to, strokeWidth = 6.dp.toPx(), cap = StrokeCap.Round)
            drawCircle(colors.signEdge, radius = 7.dp.toPx(), center = to)
            drawCircle(colors.pin, radius = 5.dp.toPx(), center = to)
            drawRect(colors.scheme.surface, topLeft = Offset(0f, size.height * 0.72f))
            drawLine(
                colors.scheme.primary,
                Offset(size.width * 0.15f, size.height * 0.86f),
                Offset(size.width * 0.6f, size.height * 0.86f),
                strokeWidth = 5.dp.toPx(),
            )
        }
        Text(name, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
    }
}

@Composable
private fun ServerForm(model: MapViewModel, button: String) {
    val current by model.settings.server.collectAsStateWithLifecycle()
    val check by model.serverCheck.collectAsStateWithLifecycle()
    var text by rememberSaveable { mutableStateOf(current?.toString().orEmpty()) }
    DisposableEffect(Unit) { onDispose { model.resetServerCheck() } }

    val isWrong = check == ServerCheck.INVALID || check == ServerCheck.UNREACHABLE
    val message = when (check) {
        ServerCheck.IDLE -> null
        ServerCheck.CHECKING -> R.string.server_checking
        ServerCheck.CONNECTED -> R.string.server_connected
        ServerCheck.INVALID -> R.string.server_invalid
        ServerCheck.UNREACHABLE -> R.string.server_unreachable
    }
    OutlinedTextField(
        value = text,
        onValueChange = {
            text = it
            model.resetServerCheck()
        },
        label = { Text(stringResource(R.string.server_label)) },
        placeholder = { Text("https://map.example.org") },
        supportingText = message?.let { { Text(stringResource(it)) } },
        isError = isWrong,
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
        modifier = Modifier.fillMaxWidth(),
    )
    MainButton(onClick = { model.checkServer(text) }, enabled = check != ServerCheck.CHECKING && text.isNotBlank()) {
        Text(button)
    }
}

@Composable
private fun Title(text: Int) = Text(
    stringResource(text),
    style = MaterialTheme.typography.titleMedium,
    color = MaterialTheme.colorScheme.primary,
    modifier = Modifier.padding(top = 8.dp).semantics { heading() },
)

@Composable
private fun Option(label: Int, isOn: Boolean, onChange: (Boolean) -> Unit) =
    Option(stringResource(label), isOn, icon = null, onChange)

@Composable
private fun Option(label: String, isOn: Boolean, icon: (@Composable () -> Unit)?, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().toggleable(value = isOn, role = Role.Switch, onValueChange = onChange).padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        icon?.invoke()
        Text(label, Modifier.weight(1f))
        Switch(checked = isOn, onCheckedChange = null)
    }
}

@Composable
private fun ClosureSource.state(): String? =
    if (status == "disabled") stringResource(R.string.data_disabled)
    else updatedInstant()?.let { stringResource(R.string.data_updated, it.relative()) }

@Composable
private fun SourceText(name: String, attribution: String, state: String?) {
    Column {
        Text(name, style = MaterialTheme.typography.bodyLarge)
        listOfNotNull(attribution.ifBlank { null }, state).forEach {
            Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
