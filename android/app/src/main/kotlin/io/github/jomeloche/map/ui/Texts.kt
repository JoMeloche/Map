package io.github.jomeloche.map.ui

import android.content.Context
import android.text.format.DateUtils
import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import io.github.jomeloche.map.Problem
import io.github.jomeloche.map.R
import io.github.jomeloche.map.core.Closure
import io.github.jomeloche.map.core.ClosureSource
import io.github.jomeloche.map.core.Severity
import java.time.Instant
import java.time.format.DateTimeParseException
import java.util.Locale

@get:StringRes
val Problem.text: Int
    get() = when (this) {
        Problem.NETWORK -> R.string.error_network
        Problem.OUTSIDE_REGION -> R.string.error_outside_region
        Problem.NO_ROUTE -> R.string.error_no_route
        Problem.BUSY -> R.string.error_busy
        Problem.SERVER -> R.string.error_other
        Problem.GPS_OFF -> R.string.error_gps_off
        Problem.GPS_PERMISSION -> R.string.error_gps_permission
        Problem.GPS_NO_FIX -> R.string.route_waiting_gps
    }

@get:StringRes
val Severity.text: Int
    get() = when (this) {
        Severity.CLOSED -> R.string.closure_closed
        Severity.PARTIAL -> R.string.closure_partial
        Severity.INFO -> R.string.closure_info
    }

val Severity.color: Color
    @Composable get() = when (this) {
        Severity.CLOSED -> LocalPalette.current.closed
        Severity.PARTIAL -> LocalPalette.current.partial
        Severity.INFO -> LocalPalette.current.info
    }

/** For the middle of a sentence. Android starts it with a capital, which is wrong there in French. */
fun Instant.relative(): String = DateUtils.getRelativeTimeSpanString(
    toEpochMilli(), System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS,
).toString().replaceFirstChar { if (Locale.getDefault().language == "fr") it.lowercase() else it.toString() }

/** Says who reported it and how old that is, because the publishers don't guarantee accuracy. */
fun Closure.sourceLine(context: Context, source: ClosureSource?): String {
    val name = source?.name ?: sourceId
    val updated = updatedAt ?: source?.updatedInstant() ?: return name
    return context.getString(R.string.closure_source, name, updated.relative())
}

fun ClosureSource.updatedInstant(): Instant? = try {
    updatedAt?.let(Instant::parse)
} catch (_: DateTimeParseException) {
    null
}
