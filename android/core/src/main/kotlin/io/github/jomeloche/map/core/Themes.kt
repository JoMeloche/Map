package io.github.jomeloche.map.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

@Serializable
class LocalName(private val en: String, private val fr: String) {
    operator fun get(language: ApiLanguage): String = if (language == ApiLanguage.FRENCH) fr else en
}

@Serializable
class Theme(val id: String, val name: LocalName, val cornerRadius: Int, val light: ThemeLook, val dark: ThemeLook) {
    fun look(isDark: Boolean): ThemeLook = if (isDark) dark else light
}

/** [style] is the map style to load, and [colors] are for what the app draws itself. */
@Serializable
class ThemeLook(val style: String, val colors: ThemeColors)

/** Colours as `#rrggbb`. */
@Serializable
class ThemeColors(
    val panel: String,
    val ink: String,
    val muted: String,
    val line: String,
    val hover: String,
    val accent: String,
    val onAccent: String,
    val route: String,
    val routeEdge: String,
    val otherRoute: String,
    val otherRouteEdge: String,
    val pin: String,
    val position: String,
    val closed: String,
    val partial: String,
    val info: String,
    val signEdge: String,
    val land: String,
    val markers: Map<String, String>,
    val markerSign: String,
)

/**
 * A kind of place that can always be shown. [layer] is hidden in every map style until it is turned on.
 * [name] is for the settings and [single] for one place. [sign] is an SVG path on a 24 by 24 grid.
 */
@Serializable
class MarkerKind(
    val id: String,
    val group: String,
    val layer: String,
    val name: LocalName,
    val single: LocalName,
    val sign: String,
)

@Serializable
class MarkerGroup(val id: String, val name: LocalName)

/** What `themes/themes.json` at the top of the repository says. It is built into the app. */
@Serializable
class Themes(
    @SerialName("themes") val all: List<Theme>,
    val markerGroups: List<MarkerGroup>,
    val markers: List<MarkerKind>,
) {
    fun theme(id: String?): Theme = all.firstOrNull { it.id == id } ?: all.first { it.id == CLASSIC }

    companion object {
        const val CLASSIC = "classic"

        private val json = Json { ignoreUnknownKeys = true }

        val shared: Themes by lazy {
            val text = checkNotNull(Themes::class.java.getResourceAsStream("/themes.json")) { "themes.json is missing" }
                .use { it.readBytes().decodeToString() }
            json.decodeFromString(text)
        }
    }
}

/** A map style from the server. */
class StyleDocument(private val json: JsonObject) {
    private val layers = json["layers"]?.jsonArray.orEmpty().map { it.jsonObject }

    /** The first layer with names. Routes and closures go below it. */
    val labelLayer: String? = layers.firstOrNull { it.text("type") == "symbol" }?.text("id")

    fun has(layerId: String): Boolean = layers.any { it.text("id") == layerId }

    /** The style with these layers turned on. */
    fun showing(layerIds: Set<String>): String {
        if (layerIds.isEmpty()) return json.toString()
        val changed = layers.map { layer ->
            if (layer.text("id") !in layerIds) return@map layer
            val layout = layer["layout"]?.jsonObject.orEmpty()
            layer.with("layout", layout.with("visibility", JsonPrimitive("visible")))
        }
        return json.with("layers", JsonArray(changed)).toString()
    }

    private fun JsonObject.text(key: String): String? = get(key)?.jsonPrimitive?.contentOrNull

    private fun Map<String, JsonElement>.with(key: String, value: JsonElement) = JsonObject(this + (key to value))
}
