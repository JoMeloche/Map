import Foundation

/// A speed or red-light camera that a route drives past.
public struct RouteCamera: Hashable, Sendable, Decodable {
    public enum Kind: String, Sendable, Decodable {
        case redLight = "red_light"
        case speed
        case speedAndRedLight = "speed_and_red_light"
        /// A road where a movable camera is sometimes set up.
        case mobileSpeed = "mobile_speed"
    }

    /// A route that passes the same camera twice has two entries with the same id.
    public var id: String
    public var kind: Kind
    /// Metres from the start of the route.
    public var distance: Double

    public init(id: String, kind: Kind, distance: Double) {
        self.id = id
        self.kind = kind
        self.distance = distance
    }

    /// Reads the cameras of each route in a route response, in the order of the routes. The navigation library
    /// drops them.
    ///
    /// Empty for an older server that doesn't send any. Cameras of an unknown kind are left out.
    public static func lists(routeResponse data: Data) -> [[RouteCamera]] {
        struct Lenient: Decodable {
            var camera: RouteCamera?
            init(from decoder: Decoder) { camera = try? RouteCamera(from: decoder) }
        }
        struct Response: Decodable {
            struct Route: Decodable { var cameras: [Lenient]? }
            var routes: [Route]
        }
        let routes = (try? JSONDecoder().decode(Response.self, from: data))?.routes ?? []
        return routes.map { ($0.cameras ?? []).compactMap(\.camera).sorted { $0.distance < $1.distance } }
    }
}

/// Decides when to warn about a camera. Follows "How to alert" in `docs/api.md`.
public struct CameraAlerts: Sendable {
    /// After a new route, the same camera isn't announced again for this long.
    static let quietTime: TimeInterval = 120

    private var cameras: [RouteCamera] = []
    private var announced: [String: Date] = [:]
    /// The one on the screen. It stays until it is passed, also when the car slows down and the warning
    /// distance shrinks.
    private var shown: RouteCamera?

    public init() {}

    /// Call for each new route. What was announced on the one before still counts.
    public mutating func follow(_ cameras: [RouteCamera]) {
        self.cameras = cameras
        shown = nil
    }

    /// The camera to show now, and whether to announce it.
    ///
    /// - Parameters:
    ///   - travelled: Metres driven since the start of the route.
    ///   - speed: In metres per second.
    public mutating func update(
        travelled: Double, speed: Double, at now: Date = Date()
    ) -> (camera: RouteCamera, isNew: Bool)? {
        let warning = min(max(speed * 15, 200), 500)
        let ahead = cameras.filter { $0.distance >= travelled }
        let due = ahead.filter { $0.distance - travelled <= warning }
        guard let nearest = due.first ?? ahead.first(where: { $0 == shown }) else {
            shown = nil
            return nil
        }
        shown = nearest
        let isNew = announced[nearest.id].map { now.timeIntervalSince($0) >= Self.quietTime } ?? true
        // The others that are due at this moment count as announced too: one sentence is enough for all.
        if isNew { for camera in due + [nearest] { announced[camera.id] = now } }
        return (nearest, isNew)
    }
}
