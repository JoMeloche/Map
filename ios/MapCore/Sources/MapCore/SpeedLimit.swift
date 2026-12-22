import Foundation

/// A speed limit as it is on the sign.
public struct SpeedLimit: Hashable, Sendable {
    public var value: Int
    public var unit: String

    /// Reads the annotation of a stretch of route. Nil where the map doesn't know the limit.
    public init?(annotation: String?) {
        struct Annotation: Decodable {
            struct Limit: Decodable { var speed: Double?; var unit: String? }
            var maxspeed: Limit?
        }
        guard let annotation,
              let limit = (try? JSONDecoder().decode(Annotation.self, from: Data(annotation.utf8)))?.maxspeed,
              let speed = limit.speed, speed > 0
        else { return nil }
        value = Int(speed.rounded())
        unit = limit.unit ?? "km/h"
    }
}
