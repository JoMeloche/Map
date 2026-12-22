import CoreLocation
import FerrostarCore
import FerrostarCoreFFI
@testable import Map
import MapCore
import XCTest

/// Checks that the navigation library and our server's API fit together.
final class RoutePlannerTests: XCTestCase {
    private var planner: RoutePlanner!
    private let destination = Waypoint(
        coordinate: GeographicCoordinate(lat: 43.6534, lng: -79.3841), kind: .break, properties: nil
    )

    override func setUpWithError() throws {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [FixtureServer.self]
        let server = try XCTUnwrap(ServerAddress("https://map.example.ca"))
        planner = RoutePlanner(client: ServerClient(server: server, configuration: configuration))
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "route", withExtension: "json"))
        FixtureServer.answer = try Data(contentsOf: url)
    }

    func testReadsRoutesAndClosures() async throws {
        let plan = try await planner.plan(from: location(speed: 0), to: [destination], alternates: 2)
        XCTAssertEqual(plan.routes.count, 2)
        XCTAssertEqual(plan.closures.avoided, ["toronto:closed"])
        XCTAssertEqual(plan.cameras.map { $0.map(\.id) }, [["toronto:1"], []])
        let route = plan.routes[0]
        XCTAssertEqual(route.distance, 1182, accuracy: 5)
        XCTAssertEqual(route.duration, 118, accuracy: 1)
        XCTAssertEqual(route.mainRoad, "Bay Street")
        XCTAssertEqual(route.steps[0].visualInstructions.first?.primaryContent.maneuverModifier, .left)
        XCTAssertFalse(route.steps[0].spokenInstructions.isEmpty)
    }

    /// An unedited answer from the real server, kept with the server's own tests.
    func testReadsTheRealServersAnswer() async throws {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "route-toronto", withExtension: "json"))
        FixtureServer.answer = try Data(contentsOf: url)
        let plan = try await planner.plan(from: location(speed: 0), to: [destination], alternates: 0)
        let route = try XCTUnwrap(plan.routes.first)
        XCTAssertGreaterThan(route.distance, 500)
        XCTAssertGreaterThan(route.duration, 60)
        XCTAssertGreaterThanOrEqual(route.steps.count, 3)
        XCTAssertTrue(route.steps.dropLast().allSatisfy { !$0.visualInstructions.isEmpty && !$0.spokenInstructions.isEmpty })
        XCTAssertTrue(route.steps.allSatisfy { !$0.instruction.isEmpty })
        let limits = route.steps.flatMap { $0.annotations ?? [] }.compactMap { SpeedLimit(annotation: $0)?.value }
        XCTAssertFalse(limits.isEmpty)
    }

    func testRequestFollowsTheContract() async throws {
        planner.options.avoidTolls = true
        _ = try await planner.plan(from: location(speed: 0), to: [destination], alternates: 2)
        XCTAssertEqual(FixtureServer.url?.absoluteString, "https://map.example.ca/api/route")
        var body = try FixtureServer.json()
        XCTAssertEqual(body["costing"] as? String, "auto")
        XCTAssertEqual(body["alternates"] as? Int, 2)
        XCTAssertEqual((body["costing_options"] as? [String: [String: Double]])?["auto"]?["use_tolls"], 0)
        var start = try XCTUnwrap((body["locations"] as? [[String: Any]])?.first)
        XCTAssertNil(start["heading"], "a parked car has no direction of travel")

        _ = try await planner.getRoutes(userLocation: location(speed: 14), waypoints: [destination])
        body = try FixtureServer.json()
        XCTAssertEqual(body["alternates"] as? Int, 0)
        start = try XCTUnwrap((body["locations"] as? [[String: Any]])?.first)
        XCTAssertEqual(start["heading"] as? Int, 90)
        XCTAssertEqual(planner.latest?.closures.avoided, ["toronto:closed"])
    }

    private func location(speed: Double) -> UserLocation {
        UserLocation(
            latitude: 43.6453, longitude: -79.3806, horizontalAccuracy: 5, course: 90, courseAccuracy: 5,
            timestamp: Date(), speed: speed, speedAccuracy: 1
        )
    }
}

private final class FixtureServer: URLProtocol {
    nonisolated(unsafe) static var answer = Data()
    nonisolated(unsafe) static var url: URL?
    nonisolated(unsafe) static var body = Data()

    static func json() throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
    }

    override class func canInit(with _: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        Self.url = request.url
        Self.body = Data()
        if let stream = request.httpBodyStream {
            stream.open()
            var buffer = [UInt8](repeating: 0, count: 65536)
            while case let count = stream.read(&buffer, maxLength: buffer.count), count > 0 {
                Self.body.append(buffer, count: count)
            }
        }
        let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Self.answer)
        client?.urlProtocolDidFinishLoading(self)
    }
}
