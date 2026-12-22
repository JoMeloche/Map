package io.github.jomeloche.map.trip

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import android.os.SystemClock
import androidx.core.content.ContextCompat
import com.stadiamaps.ferrostar.core.location.NavigationLocationProviding
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.nanoseconds
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow

/**
 * Location from the phone's satellite receiver, and from nothing else.
 *
 * Ferrostar's own `AndroidLocationProvider` prefers Android's `fused` provider, and falls back to
 * `network`. On most phones Google Play services supplies both, and the network one works by sending
 * nearby Wi-Fi and cell identifiers to Google. Don't replace this class with it.
 */
class GpsLocationProvider(private val context: Context) : NavigationLocationProviding {
    private val manager = context.getSystemService(LocationManager::class.java)

    fun hasPermission(): Boolean = ContextCompat.checkSelfPermission(
        context, Manifest.permission.ACCESS_FINE_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED

    fun isTurnedOn(): Boolean = hasGps() && manager.isProviderEnabled(LocationManager.GPS_PROVIDER)

    @SuppressLint("MissingPermission")
    override suspend fun lastLocation(): Location? {
        if (!hasPermission() || !hasGps()) return null
        return manager.getLastKnownLocation(LocationManager.GPS_PROVIDER)?.takeIf { it.isRecent() }
    }

    /** Emits nothing without permission. Goes on by itself when the user turns location on. */
    @SuppressLint("MissingPermission")
    override fun locationUpdates(intervalMillis: Long): Flow<Location> = callbackFlow {
        if (!hasPermission() || !hasGps()) {
            close()
            return@callbackFlow
        }
        lastLocation()?.let { trySend(it) }
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                trySend(location)
            }

            // Before Android 11 these have no default, and the system calls them.
            override fun onProviderEnabled(provider: String) = Unit
            override fun onProviderDisabled(provider: String) = Unit

            @Deprecated("Never called on Android 10 and later")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
        }
        manager.requestLocationUpdates(
            LocationManager.GPS_PROVIDER, intervalMillis, 0f, listener, Looper.getMainLooper(),
        )
        awaitClose { manager.removeUpdates(listener) }
    }

    private fun hasGps() = LocationManager.GPS_PROVIDER in manager.allProviders

    private fun Location.isRecent() =
        (SystemClock.elapsedRealtimeNanos() - elapsedRealtimeNanos).nanoseconds < 2.minutes
}
