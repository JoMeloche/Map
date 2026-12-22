package io.github.jomeloche.map

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import io.github.jomeloche.map.ui.App
import io.github.jomeloche.map.ui.MapTheme

class MainActivity : ComponentActivity() {
    private val model: MapViewModel by viewModels {
        viewModelFactory { initializer { MapViewModel((application as MapApplication).services) } }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { MapTheme { App(model) } }
    }

    override fun onResume() {
        super.onResume()
        // The user may have changed it in the system settings.
        model.onLocationPermissionChanged()
    }
}
