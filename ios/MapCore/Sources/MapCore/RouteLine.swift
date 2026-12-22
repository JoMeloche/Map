import Foundation

/// A route as a line that things can be placed along.
public struct RouteLine: Sendable {
    public let points: [Coordinate]
    /// Metres from the start to each point.
    private let distances: [Double]
    /// Segments by map square, so that a point is compared with the few segments near it and not with all of a
    /// route that can have tens of thousands.
    private let segments: [Square: [Int]]

    public var length: Double { distances.last ?? 0 }

    public struct Position: Hashable, Sendable {
        /// Metres from the start of the route.
        public var along: Double
        /// Metres between the route and the point.
        public var offset: Double
        /// Direction of travel there, in degrees from north.
        public var bearing: Double
    }

    public init(_ points: [Coordinate]) {
        self.points = points
        var total = 0.0
        var distances: [Double] = points.isEmpty ? [] : [0]
        for (previous, next) in zip(points, points.dropFirst()) {
            total += previous.distance(to: next)
            distances.append(total)
        }
        self.distances = distances

        var segments: [Square: [Int]] = [:]
        for index in points.indices.dropLast() {
            for square in Square.covering(points[index], points[index + 1]) { segments[square, default: []].append(index) }
        }
        self.segments = segments
    }

    /// One hundredth of a degree on each side: about 1.1 km by 0.8 km.
    private struct Square: Hashable {
        var row: Int
        var column: Int

        /// Every square that a line between two points can touch, and one more on each side. That margin is wider
        /// than any tolerance used here.
        static func covering(_ a: Coordinate, _ b: Coordinate) -> [Square] {
            let first = Square(a), last = Square(b)
            return (min(first.row, last.row) - 1 ... max(first.row, last.row) + 1).flatMap { row in
                (min(first.column, last.column) - 1 ... max(first.column, last.column) + 1).map {
                    Square(row: row, column: $0)
                }
            }
        }

        init(row: Int, column: Int) {
            self.row = row
            self.column = column
        }

        init(_ point: Coordinate) {
            row = Int((point.latitude * 100).rounded(.down))
            column = Int((point.longitude * 100).rounded(.down))
        }
    }

    /// The closest place on the route, if it is within `tolerance` metres (at most 500).
    ///
    /// `from` skips the part already driven, which matters where a route passes the same place twice.
    public func position(of point: Coordinate, within tolerance: Double, from start: Double = 0) -> Position? {
        var best: Position?
        for index in segments[Square(point)] ?? [] where distances[index + 1] >= start {
            let a = points[index], b = points[index + 1]
            let segment = a.offset(to: b)
            let target = a.offset(to: point)
            let squared = segment.east * segment.east + segment.north * segment.north
            let fraction = squared == 0 ? 0 : min(max(
                (target.east * segment.east + target.north * segment.north) / squared, 0
            ), 1)
            let east = target.east - fraction * segment.east
            let north = target.north - fraction * segment.north
            let offset = (east * east + north * north).squareRoot()
            let along = distances[index] + fraction * squared.squareRoot()
            if offset <= tolerance, along >= start, offset < best?.offset ?? .infinity {
                best = Position(along: along, offset: offset, bearing: a.bearing(to: b))
            }
        }
        return best
    }
}

/// A closure and where the route meets it.
public struct ClosureOnRoute: Identifiable, Hashable, Sendable {
    public var closure: RoadClosure
    /// Where the closure starts and ends, in metres from the start of the route.
    public var along: Double
    public var end: Double
    public var id: String { closure.id }
}

public extension RouteLine {
    /// The closures the route drives through, nearest first.
    ///
    /// A road that only crosses the route, or the other side of a divided highway, must not raise an alert. So a
    /// line has to follow the route for a while, and a stated direction has to agree with the direction of travel.
    /// `known` are the ids that the server says are on the route. They skip those checks.
    func closures(_ closures: [RoadClosure], known: Set<String> = [], at date: Date = Date()) -> [ClosureOnRoute] {
        closures.compactMap { closure -> ClosureOnRoute? in
            guard closure.isActive(at: date) else { return nil }
            let isKnown = known.contains(closure.id)
            guard let part = meeting(closure, isKnown: isKnown) else { return nil }
            return ClosureOnRoute(closure: closure, along: part.lowerBound, end: part.upperBound)
        }
        .sorted { $0.along < $1.along }
    }

    private func meeting(_ closure: RoadClosure, isKnown: Bool) -> ClosedRange<Double>? {
        let tolerance = isKnown ? 150.0 : 20.0
        func agrees(_ position: Position) -> Bool {
            isKnown || Self.direction(closure.direction, allows: position.bearing)
        }
        switch closure.geometry {
        case let .point(point):
            return position(of: point, within: tolerance).flatMap { agrees($0) ? $0.along ... $0.along : nil }
        case let .lines(lines):
            var part: ClosedRange<Double>?
            for line in lines {
                let samples = Self.samples(of: line)
                let matches = samples.compactMap { position(of: $0, within: tolerance) }.filter(agrees)
                guard let start = matches.map(\.along).min(), let end = matches.map(\.along).max() else { continue }
                let lineLength = RouteLine(line).length
                let follows = end - start >= min(60, lineLength / 2) && matches.count * 2 >= min(samples.count, 6)
                if isKnown || follows { part = min(part?.lowerBound ?? start, start) ... max(part?.upperBound ?? end, end) }
            }
            return part
        }
    }

    /// Points along a closure, close enough together that a short overlap isn't missed.
    private static func samples(of line: [Coordinate]) -> [Coordinate] {
        guard var previous = line.first else { return [] }
        var result = [previous]
        for next in line.dropFirst() {
            let pieces = min(max(Int(previous.distance(to: next) / 30), 1), 200)
            for piece in 1 ... pieces {
                let fraction = Double(piece) / Double(pieces)
                result.append(Coordinate(
                    latitude: previous.latitude + (next.latitude - previous.latitude) * fraction,
                    longitude: previous.longitude + (next.longitude - previous.longitude) * fraction
                ))
            }
            previous = next
        }
        return result
    }

    /// Signed directions are loose: "eastbound" 401 runs north-east for long stretches. Only a direction that
    /// clearly points the other way rules a closure out.
    private static func direction(_ direction: String, allows bearing: Double) -> Bool {
        guard let signed = ["N": 0.0, "E": 90, "S": 180, "W": 270][direction] else { return true }
        let difference = abs((bearing - signed + 540).truncatingRemainder(dividingBy: 360) - 180)
        return difference <= 100
    }
}

/// Decides when to warn about each closure, once per trip.
public struct ClosureAlerts: Sendable {
    public static let warningDistance = 2000.0
    private var announced: Set<String> = []

    public init() {}

    /// The closure to show now, if any: the nearest one that is close ahead or being driven through.
    public func current(_ closures: [ClosureOnRoute], travelled: Double) -> ClosureOnRoute? {
        closures.first {
            $0.closure.severity != .info && $0.end >= travelled && $0.along - travelled <= Self.warningDistance
        }
    }

    /// True the first time it is called for a closure, so that voice says it once.
    public mutating func shouldAnnounce(_ closure: ClosureOnRoute) -> Bool {
        announced.insert(closure.id).inserted
    }
}
