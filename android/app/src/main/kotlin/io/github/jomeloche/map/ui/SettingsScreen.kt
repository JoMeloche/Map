package io.github.jomeloche.map.ui

import android.content.Intent
import android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.jomeloche.map.MapViewModel
import io.github.jomeloche.map.R
import io.github.jomeloche.map.ServerCheck
import io.github.jomeloche.map.core.ClosureSource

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
                Title(R.string.avoid_title)
                Option(R.string.avoid_tolls, route.avoidTolls) { model.settings.setRoute(route.copy(avoidTolls = it)) }
                Option(R.string.avoid_highways, route.avoidHighways) { model.settings.setRoute(route.copy(avoidHighways = it)) }
                Option(R.string.avoid_ferries, route.avoidFerries) { model.settings.setRoute(route.copy(avoidFerries = it)) }
                HorizontalDivider()

                Title(R.string.server_title)
                ServerForm(model, button = stringResource(R.string.server_save))
                HorizontalDivider()

                Title(R.string.privacy_title)
                Text(stringResource(R.string.privacy_app))
                Text(stringResource(R.string.privacy_server))
                Text(stringResource(R.string.privacy_voice))
                Text(stringResource(R.string.privacy_android))
                OutlinedButton(onClick = { context.startActivity(Intent(ACTION_LOCATION_SOURCE_SETTINGS)) }) {
                    Text(stringResource(R.string.open_location_settings))
                }
                HorizontalDivider()

                Title(R.string.data_title)
                Text(stringResource(R.string.data_warning))
                SourceText(stringResource(R.string.data_osm), stringResource(R.string.data_osm_detail), null)
                closures.feed?.sources.orEmpty().forEach { SourceText(it.name, it.attribution, it.state()) }
            }
        }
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
    Button(onClick = { model.checkServer(text) }, enabled = check != ServerCheck.CHECKING && text.isNotBlank()) {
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
private fun Option(label: Int, isOn: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().toggleable(value = isOn, role = Role.Switch, onValueChange = onChange).padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(stringResource(label), Modifier.weight(1f))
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
