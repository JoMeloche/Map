package io.github.jomeloche.map

import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import io.github.jomeloche.map.ui.App
import io.github.jomeloche.map.ui.LocalPalette
import io.github.jomeloche.map.ui.MapTheme

class MainActivity : ComponentActivity() {
    private val model: MapViewModel by viewModels {
        viewModelFactory { initializer { MapViewModel((application as MapApplication).services) } }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Before the first frame, so that nothing flashes in the phone's own colours.
        showSystemBars(model.settings.look.value.isDark(resources.configuration.isNightModeActive()))
        setContent {
            val look by model.settings.look.collectAsStateWithLifecycle()
            MapTheme(look) {
                val isDark = LocalPalette.current.isDark
                LaunchedEffect(isDark) { showSystemBars(isDark) }
                App(model)
            }
        }
    }

    /** The clock and the navigation buttons have to suit the app's colours, not the phone's setting. */
    private fun showSystemBars(isDark: Boolean) {
        val style = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { isDark }
        enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
    }

    override fun onResume() {
        super.onResume()
        // The user may have changed it in the system settings.
        model.onLocationPermissionChanged()
    }
}

private fun Configuration.isNightModeActive(): Boolean =
    uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
