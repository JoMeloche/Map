import CoreLocation
@preconcurrency import FerrostarCore
@preconcurrency import FerrostarCoreFFI
import Foundation
import MapCore

/// Routes from our server, and what it says about them.
struct RoutePlan: @unchecked Sendable {
    var routes: [Route]
    /// On the first route only.
    var closures: RouteClosures
    /// One list for each route.
    var cameras: [[RouteCamera]]
}

extension Route {
    var duration: Double { steps.reduce(0) { $0 + $1.duration } }

    /// The road that most of the trip is on, to tell alternatives apart.
    var mainRoad: String? {
        var lengths: [String: Double] = [:]
        for step in steps {
            if let road = step.roadName, !road.isEmpty { lengths[road, default: 0] += step.distance }
        }
        return lengths.max { $0.value < $1.value }?.key
    }
}

/// Asks our server for routes, using the navigation library to write the request and read the answer.
final class RoutePlanner: CustomRouteProvider, @unchecked Sendable {
    private let lock = NSLock()
    private var _client: ServerClient
    private var _options = RouteOptions()
    private var _latest: RoutePlan?

    init(client: ServerClient) { _client = client }

    var client: ServerClient {
        get { lock.withLock { _client } }
        set { lock.withLock { _client = newValue } }
    }

    var options: RouteOptions {
        get { lock.withLock { _options } }
        set { lock.withLock { _options = newValue } }
    }

    /// The answer to the most recent reroute.
    var latest: RoutePlan? { lock.withLock { _latest } }

    func plan(from location: UserLocation, to waypoints: [Waypoint], alternates: Int) async throws -> RoutePlan {
        var location = location
        // The course of a car that stands still is noise, and would forbid leaving in the other direction.
        if (location.speed?.value ?? 0) < 2 { location.courseOverGround = nil }

        let client = client
        let adapter = try RouteAdapter.fromWellKnownRouteProvider(wellKnownRouteProvider: .valhalla(
            endpointUrl: client.server.endpoint("api/route").absoluteString,
            profile: "auto",
            optionsJson: options.json(alternates: alternates)
        ))
        guard case let .httpPost(_, _, body) = try adapter.generateRequest(userLocation: location, waypoints: waypoints)
        else { throw ServerError.badRequest }
        let data = try await client.route(body: body)
        let routes = try adapter.parseResponse(response: data)
        guard !routes.isEmpty else { throw ServerError.noRoute }
        var cameras = RouteCamera.lists(routeResponse: data)
        // No alert is better than one for another route.
        if cameras.count != routes.count { cameras = routes.map { _ in [] } }
        return RoutePlan(routes: routes, closures: RouteClosures(routeResponse: data), cameras: cameras)
    }

    /// Called by the navigation library when the driver leaves the route.
    func getRoutes(userLocation: UserLocation, waypoints: [Waypoint]) async throws -> [Route] {
        let plan = try await plan(from: userLocation, to: waypoints, alternates: 0)
        lock.withLock { _latest = plan }
        return plan.routes
    }
}
