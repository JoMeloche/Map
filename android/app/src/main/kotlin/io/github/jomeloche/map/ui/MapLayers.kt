package io.github.jomeloche.map.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.unit.dp
import com.stadiamaps.ferrostar.core.NavigationUiState
import com.stadiamaps.ferrostar.maplibreui.routeline.BorderedPolyline
import io.github.jomeloche.map.RouteOption
import io.github.jomeloche.map.core.ClosuresFeed
import io.github.jomeloche.map.core.LatLng
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import org.maplibre.compose.expressions.ast.Expression
import org.maplibre.compose.expressions.dsl.asString
import org.maplibre.compose.expressions.dsl.case
import org.maplibre.compose.expressions.dsl.const
import org.maplibre.compose.expressions.dsl.eq
import org.maplibre.compose.expressions.dsl.feature
import org.maplibre.compose.expressions.dsl.switch
import org.maplibre.compose.expressions.value.ColorValue
import org.maplibre.compose.expressions.value.GeometryType
import org.maplibre.compose.expressions.value.LineCap
import org.maplibre.compose.expressions.value.LineJoin
import org.maplibre.compose.layers.Anchor
import org.maplibre.compose.layers.CircleLayer
import org.maplibre.compose.layers.LineLayer
import org.maplibre.compose.sources.GeoJsonData
import org.maplibre.compose.sources.rememberGeoJsonSource
import org.maplibre.compose.util.ClickResult
import org.maplibre.compose.util.FeaturesClickHandler
import org.maplibre.compose.util.MaplibreComposable

@Immutable
class MapOverlay(
    val closures: ClosuresFeed?,
    val pin: LatLng?,
    val routes: List<RouteOption>,
    val selectedRoute: Int,
    val labelLayer: String?,
)

@Composable
@MaplibreComposable
fun OverlayLayers(overlay: MapOverlay, onClosureClick: (String) -> Unit, onRouteClick: (Int) -> Unit) {
    BelowLabels(overlay.labelLayer) {
        // The chosen route goes last, so that it is on top.
        overlay.routes.indices.sortedBy { it == overlay.selectedRoute }.forEach { index ->
            key(index, index == overlay.selectedRoute) {
                RouteOptionLayer(overlay.routes[index], index, index == overlay.selectedRoute, onRouteClick)
            }
        }
        overlay.closures?.let { ClosureLayers(it, onClosureClick) }
    }
    overlay.pin?.let { PinLayer(it) }
}

@Composable
@MaplibreComposable
fun ActiveRouteLayer(state: NavigationUiState, labelLayer: String?) {
    val points = state.routeGeometry?.takeIf { state.isNavigating() && it.size > 1 } ?: return
    BelowLabels(labelLayer) { BorderedPolyline(points, color = LocalPalette.current.route, borderColor = LocalPalette.current.routeEdge) }
}

@Composable
@MaplibreComposable
private fun BelowLabels(labelLayer: String?, content: @Composable () -> Unit) {
    if (labelLayer == null) content() else Anchor.Below(labelLayer, content)
}

@Composable
@MaplibreComposable
private fun RouteOptionLayer(option: RouteOption, index: Int, isSelected: Boolean, onClick: (Int) -> Unit) {
    val json = remember(option) {
        lineFeature(option.planned.route.geometry.map { LatLng(it.lat, it.lng) })
    }
    val source = rememberGeoJsonSource(GeoJsonData.JsonString(json))
    val palette = LocalPalette.current
    val name = if (isSelected) "selected" else "other"
    LineLayer(
        id = "route-$name-$index-border",
        source = source,
        color = const(if (isSelected) palette.routeEdge else palette.otherRouteEdge),
        width = const(12.dp),
        cap = const(LineCap.Round),
        join = const(LineJoin.Round),
    )
    LineLayer(
        id = "route-$name-$index",
        source = source,
        color = const(if (isSelected) palette.route else palette.otherRoute),
        width = const(8.dp),
        cap = const(LineCap.Round),
        join = const(LineJoin.Round),
        onClick = {
            onClick(index)
            ClickResult.Consume
        },
    )
}

@Composable
@MaplibreComposable
private fun ClosureLayers(feed: ClosuresFeed, onClick: (String) -> Unit) {
    val source = rememberGeoJsonSource(GeoJsonData.JsonString(feed.geoJson))
    val palette = LocalPalette.current
    val color: Expression<ColorValue> = switch(
        feature["severity"].asString(),
        case("closed", const(palette.closed)),
        case("partial", const(palette.partial)),
        fallback = const(palette.info),
    )
    val open: FeaturesClickHandler = { features ->
        val id = features.firstNotNullOfOrNull { it.properties?.get("id")?.jsonPrimitive?.contentOrNull }
        if (id != null) onClick(id)
        if (id != null) ClickResult.Consume else ClickResult.Pass
    }
    LineLayer(
        id = "closure-lines",
        source = source,
        minZoom = 7f,
        color = color,
        width = const(5.dp),
        cap = const(LineCap.Round),
        join = const(LineJoin.Round),
        onClick = open,
    )
    CircleLayer(
        id = "closure-points",
        source = source,
        minZoom = 8f,
        // Without this, every bend in a line would get a circle too.
        filter = feature.geometryType() eq const(GeometryType.Point),
        color = color,
        radius = const(7.dp),
        strokeColor = const(palette.signEdge),
        strokeWidth = const(2.dp),
        onClick = open,
    )
}

@Composable
@MaplibreComposable
private fun PinLayer(position: LatLng) {
    val source = rememberGeoJsonSource(
        GeoJsonData.JsonString(
            """{"type":"Feature","properties":{},"geometry":{"type":"Point","coordinates":[${position.lon},${position.lat}]}}""",
        ),
    )
    CircleLayer(
        id = "pin",
        source = source,
        color = const(LocalPalette.current.pin),
        radius = const(9.dp),
        strokeColor = const(LocalPalette.current.signEdge),
        strokeWidth = const(4.dp),
    )
}

private fun lineFeature(points: List<LatLng>): String = points.joinToString(
    separator = ",",
    prefix = """{"type":"Feature","properties":{},"geometry":{"type":"LineString","coordinates":[""",
    postfix = "]}}",
) { "[${it.lon},${it.lat}]" }
