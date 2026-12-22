package io.github.jomeloche.map.ui

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.jomeloche.map.MapViewModel

@Composable
fun App(model: MapViewModel) {
    val welcomed by model.settings.welcomed.collectAsStateWithLifecycle()
    val server by model.settings.server.collectAsStateWithLifecycle()
    var showSettings by rememberSaveable { mutableStateOf(false) }

    if (!welcomed || server == null) {
        WelcomeScreen(model)
        return
    }
    MapScreen(model, onOpenSettings = { showSettings = true })
    if (showSettings) {
        BackHandler { showSettings = false }
        SettingsScreen(model, onClose = { showSettings = false })
    }
}
