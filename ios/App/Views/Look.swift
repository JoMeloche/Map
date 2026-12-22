import MapCore
import SwiftUI

/// The colours and shapes of the chosen theme, for the light or the dark screen.
struct Look {
    /// Classic keeps the look the app had before it had themes: the system's materials and text colours.
    let isClassic: Bool
    let accent, onAccent: Color
    let panel, ink, muted: AnyShapeStyle
    let banner, onBanner: Color
    let closed, onClosed, partial: Color
    let radius: Double
    /// The background of lists and of the rows in them. Nil means the system's own.
    let page, row: Color?
    let markers: [String: Color]
    let markerSign: Color
    let map: MapColors

    init(_ theme: Theme, dark: Bool) {
        let colors = theme.variant(dark: dark).colors
        isClassic = theme.id == "classic"
        markers = colors.markers.mapValues { Color($0) }
        markerSign = Color(colors.markerSign)
        if isClassic {
            accent = Color("AccentColor")
            onAccent = .white
            panel = AnyShapeStyle(.regularMaterial)
            ink = AnyShapeStyle(.primary)
            muted = AnyShapeStyle(.secondary)
            banner = Color(red: 0.05, green: 0.3, blue: 0.2)
            onBanner = .white
            closed = .red
            onClosed = .white
            partial = .orange
            radius = 20
            page = nil
            row = nil
            map = .classic
        } else {
            accent = Color(colors.accent)
            onAccent = Color(colors.onAccent)
            panel = AnyShapeStyle(Color(colors.panel))
            ink = AnyShapeStyle(Color(colors.ink))
            muted = AnyShapeStyle(Color(colors.muted))
            banner = Color(colors.accent)
            onBanner = Color(colors.onAccent)
            closed = Color(colors.closed)
            onClosed = Color(colors.signEdge)
            partial = Color(colors.partial)
            radius = theme.cornerRadius
            page = Color(colors.panel)
            row = Color(colors.hover)
            map = MapColors(colors)
        }
    }
}

/// What the app draws on the map itself. The rest of the map's colours come with the server's style.
struct MapColors: Equatable {
    var route, routeEdge, otherRoute: UIColor
    /// Nil draws the other routes without an outline.
    var otherRouteEdge: UIColor?
    /// Nil keeps the map library's own red pin.
    var pin: UIColor?
    var position: UIColor?
    var closed, partial, info: String
    var closureEdge: UIColor

    static let classic = MapColors(
        route: UIColor(red: 0.2, green: 0.5, blue: 1, alpha: 1),
        routeEdge: UIColor(red: 0.05, green: 0.25, blue: 0.6, alpha: 1),
        otherRoute: .systemGray, otherRouteEdge: nil, pin: nil, position: UIColor(named: "AccentColor"),
        closed: "#d92020", partial: "#f08c00", info: "#8a8f98", closureEdge: .white
    )
}

extension MapColors {
    init(_ colors: ThemeColors) {
        self.init(
            route: UIColor(colors.route), routeEdge: UIColor(colors.routeEdge), otherRoute: UIColor(colors.otherRoute),
            otherRouteEdge: UIColor(colors.otherRouteEdge), pin: UIColor(colors.pin), position: UIColor(colors.position),
            closed: colors.closed.text, partial: colors.partial.text, info: colors.info.text,
            closureEdge: UIColor(colors.signEdge)
        )
    }
}

extension Color {
    init(_ hex: HexColor) { self.init(.sRGB, red: hex.red, green: hex.green, blue: hex.blue) }
}

extension UIColor {
    convenience init(_ hex: HexColor) { self.init(red: hex.red, green: hex.green, blue: hex.blue, alpha: 1) }
}

extension ThemeCatalog {
    /// `themes/themes.json`, copied into the app when it is built.
    static let bundled: ThemeCatalog = {
        guard let url = Bundle.main.url(forResource: "themes", withExtension: "json"),
              let data = try? Data(contentsOf: url), let catalog = try? ThemeCatalog(json: data)
        else { fatalError("themes.json is missing from the app or can't be read") }
        return catalog
    }()
}

extension EnvironmentValues {
    @Entry var look = Look(ThemeCatalog.bundled.theme(nil), dark: false)
}

extension View {
    /// For the root of a screen. A sheet is a screen of its own.
    func themed(_ look: Look) -> some View {
        environment(\.look, look)
            .tint(look.accent)
            .foregroundStyle(look.ink, look.muted)
            .buttonBorderShape(look.isClassic ? .automatic : .roundedRectangle(radius: look.radius))
    }

    /// For a list or form. The rows also need `listRowBackground(look.row)`.
    func themedPage(_ look: Look) -> some View {
        scrollContentBackground(look.page == nil ? .automatic : .hidden)
            .background(look.page ?? .clear)
    }
}

/// Whether the screen is light or dark.
enum Appearance: String, CaseIterable {
    case device, light, dark

    var name: LocalizedStringKey {
        switch self {
        case .device: "Same as device"
        case .light: "Light"
        case .dark: "Dark"
        }
    }

    /// On the windows, because sheets don't follow SwiftUI's `preferredColorScheme` back to the device's choice.
    @MainActor func apply() {
        let style: UIUserInterfaceStyle = switch self {
        case .device: .unspecified
        case .light: .light
        case .dark: .dark
        }
        for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
            for window in scene.windows { window.overrideUserInterfaceStyle = style }
        }
    }
}
