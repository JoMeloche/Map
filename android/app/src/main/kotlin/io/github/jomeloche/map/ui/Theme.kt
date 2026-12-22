package io.github.jomeloche.map.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import com.stadiamaps.ferrostar.composeui.theme.DefaultNavigationUITheme
import com.stadiamaps.ferrostar.composeui.theme.NavigationUITheme
import com.stadiamaps.ferrostar.composeui.theme.RoadNameViewTheme
import com.stadiamaps.ferrostar.maplibreui.NavigationMapPuckStyle
import io.github.jomeloche.map.Appearance
import io.github.jomeloche.map.Look
import io.github.jomeloche.map.core.Theme
import io.github.jomeloche.map.core.ThemeColors
import io.github.jomeloche.map.core.Themes

private val Light = lightColorScheme(
    primary = Color(0xFF0B5D4E),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFCDEBE2),
    onPrimaryContainer = Color(0xFF00201A),
    secondaryContainer = Color(0xFFDCE8E3),
    onSecondaryContainer = Color(0xFF12201C),
    surface = Color(0xFFFBFDFB),
    onSurface = Color(0xFF191C1B),
    surfaceVariant = Color(0xFFE6EBE8),
    onSurfaceVariant = Color(0xFF43504B),
    error = Color(0xFFB3261E),
)

private val Dark = darkColorScheme(
    primary = Color(0xFF8AD6C2),
    onPrimary = Color(0xFF00382D),
    primaryContainer = Color(0xFF0B5D4E),
    onPrimaryContainer = Color(0xFFCDEBE2),
    secondaryContainer = Color(0xFF2C3B36),
    onSecondaryContainer = Color(0xFFDCE8E3),
    surface = Color(0xFF111413),
    onSurface = Color(0xFFE1E3E1),
    surfaceVariant = Color(0xFF2A312E),
    onSurfaceVariant = Color(0xFFBDC9C4),
    error = Color(0xFFF2B8B5),
)

/** What the app draws itself: panels, routes, closures and pins. */
@Immutable
data class Palette(
    val scheme: ColorScheme,
    val isDark: Boolean,
    val route: Color,
    val routeEdge: Color,
    val otherRoute: Color,
    val otherRouteEdge: Color,
    val closed: Color,
    val partial: Color,
    val info: Color,
    /** The outline and symbol of closure signs and pins. */
    val signEdge: Color,
    val pin: Color,
    /** Behind the map until it has loaded. */
    val land: Color,
    val markers: Map<String, Color>,
    val markerSign: Color,
    val sheetShape: Shape,
    val searchShape: Shape,
    val cardShape: Shape,
    val buttonShape: Shape,
    val position: NavigationMapPuckStyle,
    /** The arrow during a trip, which is always on a white disc. */
    val arrow: NavigationMapPuckStyle,
    val guidance: NavigationUITheme,
)

val LocalPalette = staticCompositionLocalOf<Palette> { error("Use MapTheme") }

fun palette(theme: Theme, isDark: Boolean): Palette =
    if (theme.id == Themes.CLASSIC) classic(theme, isDark) else fromFile(theme, isDark)

/** The app's first look. It differs a little from the shared file, on purpose. */
private fun classic(theme: Theme, isDark: Boolean) = with(theme.look(isDark).colors) {
    Palette(
        scheme = if (isDark) Dark else Light,
        isDark = isDark,
        route = Color(0xFF2A6FDB),
        routeEdge = Color.White,
        otherRoute = Color(0xFF8A97A8),
        otherRouteEdge = Color.White,
        closed = Color(0xFFC62828),
        partial = Color(0xFFE07B00),
        info = Color(0xFF6B7280),
        signEdge = Color.White,
        pin = Color(0xFF0B5D4E),
        land = land.toColor(),
        markers = markers.mapValues { it.value.toColor() },
        markerSign = markerSign.toColor(),
        sheetShape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
        searchShape = RoundedCornerShape(28.dp),
        cardShape = RoundedCornerShape(16.dp),
        buttonShape = CircleShape,
        position = NavigationMapPuckStyle(),
        arrow = NavigationMapPuckStyle(),
        guidance = DefaultNavigationUITheme,
    )
}

private fun fromFile(theme: Theme, isDark: Boolean) = with(theme.look(isDark).colors) {
    val radius = theme.cornerRadius.dp
    val onRoute = routeEdge.toColor()
    Palette(
        scheme = scheme(isDark),
        isDark = isDark,
        route = route.toColor(),
        routeEdge = onRoute,
        otherRoute = otherRoute.toColor(),
        otherRouteEdge = otherRouteEdge.toColor(),
        closed = closed.toColor(),
        partial = partial.toColor(),
        info = info.toColor(),
        signEdge = signEdge.toColor(),
        pin = pin.toColor(),
        land = land.toColor(),
        markers = markers.mapValues { it.value.toColor() },
        markerSign = markerSign.toColor(),
        sheetShape = RoundedCornerShape(topStart = radius, topEnd = radius),
        searchShape = RoundedCornerShape(radius),
        cardShape = RoundedCornerShape(radius * 0.75f),
        buttonShape = RoundedCornerShape(radius),
        position = puck(position.toColor(), onRoute),
        arrow = puck(theme.light.colors.position.toColor(), Color.White),
        guidance = RouteColoredGuidance(route.toColor(), onRoute),
    )
}

private fun puck(color: Color, edge: Color) = NavigationMapPuckStyle(
    dotFillColorCurrentLocation = color,
    dotFillColorOldLocation = color,
    dotStrokeColor = edge,
    accuracyStrokeColor = color,
    accuracyFillColor = color.copy(alpha = 0.16f),
    bearingColor = color,
)

private fun ThemeColors.scheme(isDark: Boolean): ColorScheme {
    val base = if (isDark) darkColorScheme() else lightColorScheme()
    return base.copy(
        primary = accent.toColor(),
        onPrimary = onAccent.toColor(),
        primaryContainer = hover.toColor(),
        onPrimaryContainer = ink.toColor(),
        secondary = accent.toColor(),
        onSecondary = onAccent.toColor(),
        secondaryContainer = hover.toColor(),
        onSecondaryContainer = ink.toColor(),
        background = panel.toColor(),
        onBackground = ink.toColor(),
        surface = panel.toColor(),
        onSurface = ink.toColor(),
        surfaceVariant = line.toColor(),
        onSurfaceVariant = muted.toColor(),
        surfaceContainerHighest = hover.toColor(),
        // Without this, raised panels are mixed with the accent colour.
        surfaceTint = panel.toColor(),
        outline = muted.toColor(),
        outlineVariant = line.toColor(),
        error = closed.toColor(),
    )
}

/** Ferrostar's guidance follows the colour scheme, except for the road name under the arrow. */
private class RouteColoredGuidance(route: Color, onRoute: Color) : NavigationUITheme by DefaultNavigationUITheme {
    private val roadName = object : RoadNameViewTheme {
        override val textStyle: TextStyle
            @Composable get() = MaterialTheme.typography.labelSmall.copy(color = onRoute)
        override val backgroundColor: Color
            @Composable get() = route
        override val borderColor: Color
            @Composable get() = onRoute
    }

    override val roadNameViewTheme: RoadNameViewTheme
        @Composable get() = roadName
}

fun String.toColor() = Color(0xFF000000 or removePrefix("#").toLong(16))

@Composable
fun MapTheme(look: Look, content: @Composable () -> Unit) {
    val isDark = when (look.appearance) {
        Appearance.DEVICE -> isSystemInDarkTheme()
        Appearance.LIGHT -> false
        Appearance.DARK -> true
    }
    val palette = remember(look.theme, isDark) { palette(look.theme, isDark) }
    CompositionLocalProvider(LocalPalette provides palette) {
        MaterialTheme(colorScheme = palette.scheme, content = content)
    }
}

@Composable
fun MainButton(onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, content: @Composable RowScope.() -> Unit) =
    Button(onClick, modifier, enabled, shape = LocalPalette.current.buttonShape, content = content)

@Composable
fun OtherButton(onClick: () -> Unit, modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) =
    OutlinedButton(onClick, modifier, shape = LocalPalette.current.buttonShape, content = content)
