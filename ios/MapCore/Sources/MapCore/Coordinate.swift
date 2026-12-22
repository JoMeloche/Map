import Foundation

public struct Coordinate: Hashable, Sendable {
    public var latitude: Double
    public var longitude: Double

    public init(latitude: Double, longitude: Double) {
        self.latitude = latitude
        self.longitude = longitude
    }

    /// Rounded to two decimals, about one kilometre. Search only needs to know the neighbourhood.
    public var roughened: Coordinate {
        Coordinate(latitude: (latitude * 100).rounded() / 100, longitude: (longitude * 100).rounded() / 100)
    }

    /// Metres to another point. Accurate to well under one percent at the distances the app compares.
    public func distance(to other: Coordinate) -> Double {
        let offset = offset(to: other)
        return (offset.east * offset.east + offset.north * offset.north).squareRoot()
    }

    /// Degrees clockwise from north, 0 to 360.
    public func bearing(to other: Coordinate) -> Double {
        let offset = offset(to: other)
        let degrees = atan2(offset.east, offset.north) * 180 / .pi
        return degrees < 0 ? degrees + 360 : degrees
    }

    /// Metres east and north, on a plane that touches the Earth between the two points.
    func offset(to other: Coordinate) -> (east: Double, north: Double) {
        let metresPerDegree = 111_195.0
        let middle = (latitude + other.latitude) / 2 * .pi / 180
        return (
            (other.longitude - longitude) * metresPerDegree * cos(middle),
            (other.latitude - latitude) * metresPerDegree
        )
    }
}

/// A GeoJSON geometry, limited to the kinds the server sends.
public enum Geometry: Hashable, Sendable, Decodable {
    case point(Coordinate)
    case lines([[Coordinate]])

    private enum Key: String, CodingKey { case type, coordinates }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: Key.self)
        func coordinate(_ pair: [Double]) throws -> Coordinate {
            guard pair.count >= 2 else {
                throw DecodingError.dataCorruptedError(
                    forKey: .coordinates, in: container, debugDescription: "A position needs two numbers"
                )
            }
            return Coordinate(latitude: pair[1], longitude: pair[0])
        }
        switch try container.decode(String.self, forKey: .type) {
        case "Point":
            self = try .point(coordinate(container.decode([Double].self, forKey: .coordinates)))
        case "LineString":
            self = try .lines([container.decode([[Double]].self, forKey: .coordinates).map(coordinate)])
        case "MultiLineString":
            self = try .lines(container.decode([[[Double]]].self, forKey: .coordinates).map { try $0.map(coordinate) })
        case let other:
            throw DecodingError.dataCorruptedError(
                forKey: .type, in: container, debugDescription: "Unsupported geometry \(other)"
            )
        }
    }
}
