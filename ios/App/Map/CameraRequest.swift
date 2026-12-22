import Foundation
import MapCore

/// Something the map should do once. Each request is new, even if it asks for the same thing again.
struct CameraRequest: Equatable {
    enum Target: Equatable {
        /// Ontario and Quebec, before the location is known.
        case region
        case follow
        case drive
        case place(Coordinate)
        case fit([Coordinate])
    }

    let id = UUID()
    let target: Target

    init(_ target: Target) { self.target = target }

    static func == (a: Self, b: Self) -> Bool { a.id == b.id }
}
