package io.github.jomeloche.map.core

import java.util.Locale
import kotlin.math.roundToInt
import kotlin.math.roundToLong

fun formatDistance(meters: Double, locale: Locale): String = when {
    meters < 995 -> "${(meters / 10).roundToInt() * 10} m"
    meters < 9_950 -> String.format(locale, "%.1f km", meters / 1000)
    else -> String.format(locale, "%.0f km", meters / 1000)
}

fun formatDuration(seconds: Double): String {
    val minutes = (seconds / 60).roundToLong().coerceAtLeast(1)
    val hours = minutes / 60
    return when {
        hours == 0L -> "$minutes min"
        minutes % 60 == 0L -> "$hours h"
        else -> "$hours h ${minutes % 60} min"
    }
}
