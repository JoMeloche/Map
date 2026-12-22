import Foundation

/// The themes and marker categories in `themes/themes.json`, which the server, the web map and both apps share.
public struct ThemeCatalog: Decodable, Sendable {
    public var themes: [Theme]
    public var markerGroups: [MarkerGroup]
    public var markers: [MarkerCategory]

    public init(json: Data) throws { self = try JSONDecoder().decode(Self.self, from: json) }

    /// Classic if the id is missing, or comes from a version of the app that had other themes.
    public func theme(_ id: String?) -> Theme { themes.first { $0.id == id } ?? themes[0] }
}

public struct Theme: Decodable, Identifiable, Hashable, Sendable {
    public struct Variant: Decodable, Hashable, Sendable {
        /// The name of the map style on the server.
        public var style: String
        public var colors: ThemeColors
    }

    public var id: String
    public var name: LocalName
    public var cornerRadius: Double
    public var light: Variant
    public var dark: Variant

    public func variant(dark isDark: Bool) -> Variant { isDark ? dark : light }
}

public struct ThemeColors: Decodable, Hashable, Sendable {
    public var panel, ink, muted, line, hover, accent, onAccent: HexColor
    public var route, routeEdge, otherRoute, otherRouteEdge, pin, position: HexColor
    public var closed, partial, info, signEdge: HexColor
    /// By category id.
    public var markers: [String: HexColor]
    public var markerSign: HexColor
}

/// A heading over some of the categories.
public struct MarkerGroup: Decodable, Identifiable, Hashable, Sendable {
    public var id: String
    public var name: LocalName
}

/// A kind of place that can always show on the map.
public struct MarkerCategory: Decodable, Identifiable, Hashable, Sendable {
    public var id: String
    /// The layer in every map style that draws it, hidden until the app shows it.
    public var layer: String
    /// The id of its `MarkerGroup`.
    public var group: String
    public var name: LocalName
    /// For one place, such as "Gas station".
    public var single: LocalName
    /// An SVG path on a 24 by 24 grid. See `VectorPath`.
    public var sign: String
}

public struct LocalName: Decodable, Hashable, Sendable {
    public var en, fr: String

    public func text(french: Bool) -> String { french ? fr : en }
}

/// A colour written as `#rrggbb`.
public struct HexColor: Decodable, Hashable, Sendable {
    public var text: String
    /// From 0 to 1.
    public var red, green, blue: Double

    public init?(_ text: String) {
        guard text.count == 7, text.hasPrefix("#"), let value = UInt32(text.dropFirst(), radix: 16) else { return nil }
        self.text = text
        red = Double(value >> 16) / 255
        green = Double(value >> 8 & 0xFF) / 255
        blue = Double(value & 0xFF) / 255
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        guard let color = Self(try container.decode(String.self)) else {
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not a colour like #1a2b3c")
        }
        self = color
    }
}
