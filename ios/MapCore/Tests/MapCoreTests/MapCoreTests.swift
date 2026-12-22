import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import MapCore
import XCTest

final class GeometryTests: XCTestCase {
    /// About 1.1 km due north from Toronto's Union Station, then 800 m east.
    let route = RouteLine([
        Coordinate(latitude: 43.6450, longitude: -79.3800),
        Coordinate(latitude: 43.6550, longitude: -79.3800),
        Coordinate(latitude: 43.6550, longitude: -79.3700),
    ])

    func testDistanceAndBearing() {
        let toronto = Coordinate(latitude: 43.6453, longitude: -79.3806)
        let montreal = Coordinate(latitude: 45.5019, longitude: -73.5674)
        XCTAssertEqual(toronto.distance(to: montreal), 504_000, accuracy: 5000)
        XCTAssertEqual(route.points[0].bearing(to: route.points[1]), 0, accuracy: 0.01)
        XCTAssertEqual(route.points[1].bearing(to: route.points[2]), 90, accuracy: 0.01)
        XCTAssertEqual(route.length, 1112 + 805, accuracy: 5)
    }

    func testPositionAlongRoute() throws {
        let near = Coordinate(latitude: 43.6500, longitude: -79.3801)
        let position = try XCTUnwrap(route.position(of: near, within: 20))
        XCTAssertEqual(position.along, 556, accuracy: 2)
        XCTAssertEqual(position.offset, 8, accuracy: 1)
        XCTAssertNil(route.position(of: near, within: 5))
        XCTAssertNil(route.position(of: near, within: 20, from: 700))
    }

    func testClosureAlongRouteIsFoundAndCrossingRoadIsNot() {
        let along = closure("along", [(43.6500, -79.3800), (43.6520, -79.3800)])
        let crossing = closure("crossing", [(43.6500, -79.3850), (43.6500, -79.3750)])
        let nearby = closure("parallel", [(43.6500, -79.3810), (43.6520, -79.3810)])
        XCTAssertEqual(route.closures([crossing, along, nearby]).map(\.id), ["along"])
        XCTAssertEqual(route.closures([along])[0].along, 556, accuracy: 5)
        XCTAssertEqual(route.closures([along])[0].end, 778, accuracy: 5)
    }

    func testShortClosureAlongRouteIsFound() {
        XCTAssertEqual(route.closures([closure("short", [(43.6500, -79.3800), (43.6502, -79.3800)])]).count, 1)
    }

    func testOppositeDirectionIsIgnoredUnlessServerSaysOtherwise() {
        var south = closure("south", [(43.6500, -79.3800), (43.6520, -79.3800)])
        south.direction = "S"
        XCTAssertTrue(route.closures([south]).isEmpty)
        XCTAssertEqual(route.closures([south], known: ["south"]).count, 1)
        south.direction = "N"
        XCTAssertEqual(route.closures([south]).count, 1)
    }

    func testInactiveClosuresAreIgnored() {
        var closure = closure("later", [(43.6500, -79.3800), (43.6520, -79.3800)])
        closure.startsAt = Date(timeIntervalSinceNow: 3600)
        XCTAssertTrue(route.closures([closure]).isEmpty)
        closure.startsAt = nil
        closure.endsAt = Date(timeIntervalSinceNow: -60)
        XCTAssertTrue(route.closures([closure]).isEmpty)
    }

    func testAlertsWarnOnceAndOnlyAhead() {
        let near = ClosureOnRoute(closure: closure("near", []), along: 5000, end: 5300)
        var alerts = ClosureAlerts()
        XCTAssertNil(alerts.current([near], travelled: 1000))
        XCTAssertEqual(alerts.current([near], travelled: 3500)?.id, "near")
        XCTAssertEqual(alerts.current([near], travelled: 5200)?.id, "near", "still inside it")
        XCTAssertNil(alerts.current([near], travelled: 5301))
        XCTAssertTrue(alerts.shouldAnnounce(near))
        XCTAssertFalse(alerts.shouldAnnounce(near))
    }

    /// Toronto to Montréal has roughly this many points, and the closure feeds this many entries.
    func testLongRouteIsFastEnough() {
        let points = (0 ..< 20000).map {
            Coordinate(latitude: 43.6 + Double($0) * 0.0001, longitude: -79.3 + Double($0) * 0.0003)
        }
        let closures = (0 ..< 2000).map { index in
            closure("\(index)", [(43.6 + Double(index) * 0.001, -79), (43.601 + Double(index) * 0.001, -79)])
        }
        let start = Date()
        _ = RouteLine(points).closures(closures)
        XCTAssertLessThan(Date().timeIntervalSince(start), 5)
    }

    private func closure(_ id: String, _ line: [(Double, Double)]) -> RoadClosure {
        RoadClosure(id: id, geometry: .lines([line.map { Coordinate(latitude: $0.0, longitude: $0.1) }]))
    }
}

final class DecodingTests: XCTestCase {
    func testClosureFeedFromTheContract() throws {
        let json = """
        {"type": "FeatureCollection", "updated_at": "2026-12-22T12:10:00Z",
         "sources": [{"id": "quebec511", "name": "Québec 511", "attribution": "MTMD, CC-BY 4.0",
                      "url": "https://www.quebec511.info", "updated_at": "2026-12-22T12:10:00.250Z", "status": "ok"}],
         "features": [
          {"type": "Feature", "id": "quebec511:149555",
           "geometry": {"type": "LineString", "coordinates": [[-73.52, 45.59], [-73.51, 45.58]]},
           "properties": {"id": "quebec511:149555", "source": "quebec511", "severity": "partial",
             "cause": "construction", "road": null, "direction": "both", "title": "Refurbishment",
             "description": "1 of 3 lanes closed", "starts_at": "2026-12-14T10:00:00Z", "ends_at": null,
             "updated_at": null}},
          {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": []}, "properties": {"id": "bad"}}]}
        """
        let feed = try ServerClient.decoder.decode(ClosureFeed.self, from: Data(json.utf8))
        XCTAssertEqual(feed.closures.count, 1, "the unreadable feature is skipped, not fatal")
        let closure = feed.closures[0]
        XCTAssertEqual(closure.severity, .partial)
        XCTAssertNil(closure.road)
        XCTAssertEqual(closure.geometry, .lines([[
            Coordinate(latitude: 45.59, longitude: -73.52), Coordinate(latitude: 45.58, longitude: -73.51),
        ]]))
        XCTAssertEqual(feed.source(of: closure)?.name, "Québec 511")
        XCTAssertNotNil(feed.sources[0].updatedAt)
    }

    func testRouteClosures() {
        let data = Data(#"{"code":"Ok","closures":{"avoided":["a"],"remaining":["b"],"updated_at":null}}"#.utf8)
        XCTAssertEqual(RouteClosures(routeResponse: data), RouteClosures(avoided: ["a"], remaining: ["b"]))
        XCTAssertEqual(RouteClosures(routeResponse: Data(#"{"code":"Ok"}"#.utf8)), .none)
    }

    func testRouteOptions() throws {
        var options = RouteOptions()
        options.avoidTolls = true
        options.french = true
        let json = try XCTUnwrap(
            JSONSerialization.jsonObject(with: Data(options.json(alternates: 2).utf8)) as? [String: Any]
        )
        let auto = (json["costing_options"] as? [String: [String: Double]])?["auto"]
        XCTAssertEqual(auto, ["use_tolls": 0, "use_highways": 1, "use_ferry": 0.5])
        XCTAssertEqual(json["language"] as? String, "fr-FR")
        XCTAssertEqual(json["alternates"] as? Int, 2)
    }

    func testSpeedLimit() {
        let limit = SpeedLimit(annotation: #"{"maxspeed":{"speed":40,"unit":"km/h"},"speed":8.1}"#)
        XCTAssertEqual(limit?.value, 40)
        XCTAssertEqual(limit?.unit, "km/h")
        XCTAssertNil(SpeedLimit(annotation: #"{"maxspeed":{"unknown":true}}"#))
        XCTAssertNil(SpeedLimit(annotation: #"{"maxspeed":{"none":true}}"#))
        XCTAssertNil(SpeedLimit(annotation: nil))
    }

    func testDistances() {
        let english = Locale(identifier: "en_CA"), french = Locale(identifier: "fr_CA")
        XCTAssertEqual(DistanceText.string(metres: 43, miles: false, locale: english), "40 m")
        XCTAssertEqual(DistanceText.string(metres: 320, miles: false, locale: english), "300 m")
        XCTAssertEqual(DistanceText.string(metres: 990, miles: false, locale: english), "1.0 km")
        XCTAssertEqual(DistanceText.string(metres: 1240, miles: false, locale: french), "1,2 km")
        XCTAssertEqual(DistanceText.string(metres: 54600, miles: false, locale: english), "55 km")
        XCTAssertEqual(DistanceText.string(metres: 90, miles: true, locale: english), "300 ft")
        XCTAssertEqual(DistanceText.string(metres: 2000, miles: true, locale: english), "1.2 mi")
    }
}

final class ServerTests: XCTestCase {
    func testServerAddress() {
        XCTAssertEqual(ServerAddress(" https://map.example.ca/ ")?.url.absoluteString, "https://map.example.ca")
        XCTAssertNotNil(ServerAddress("http://localhost:8080"))
        XCTAssertNotNil(ServerAddress("http://192.168.1.20:8080"))
        XCTAssertNil(ServerAddress("http://map.example.ca"), "plain HTTP over the internet")
        XCTAssertNil(ServerAddress("http://192.168.1.20.example.ca"))
        XCTAssertNil(ServerAddress("ftp://localhost"))
        XCTAssertNil(ServerAddress("https://user@map.example.ca"))
        XCTAssertNil(ServerAddress(""))
    }

    func testMapStyle() {
        let server = ServerAddress("https://map.example.ca")!
        XCTAssertEqual(
            server.mapStyle("dark", language: "fr").absoluteString,
            "https://map.example.ca/map/style/dark.json?lang=fr"
        )
        XCTAssertEqual(
            server.mapStyle("light", language: "en").absoluteString,
            "https://map.example.ca/map/style/light.json"
        )
    }

    func testOtherHostsAreRefused() async throws {
        ServerOnly.server = ServerAddress("https://map.example.ca")
        defer { ServerOnly.server = nil }
        func refused(_ url: String) -> Bool { ServerOnly.canInit(with: URLRequest(url: URL(string: url)!)) }
        XCTAssertFalse(refused("https://map.example.ca/api/closures"))
        XCTAssertTrue(refused("http://map.example.ca/api/closures"), "a downgrade to HTTP")
        XCTAssertTrue(refused("https://map.example.ca:8443/"))
        XCTAssertTrue(refused("https://gs-loc.apple.com/"))
        XCTAssertTrue(refused("https://maps.googleapis.com/"))

        let session = URLSession(configuration: ServerOnly.sessionConfiguration)
        do {
            _ = try await session.data(from: URL(string: "https://maps.googleapis.com/maps/api")!)
            XCTFail("The request should have been refused")
        } catch {}
        XCTAssertTrue(ServerOnly.blockedHosts.contains("maps.googleapis.com"))
    }

    func testSearchSendsRoundedLocationInTheBody() async throws {
        let client = ServerClient(server: ServerAddress("https://map.example.ca")!, configuration: .stubbed)
        Stub.respond = { request, body in
            XCTAssertEqual(request.url?.absoluteString, "https://map.example.ca/api/search")
            let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any]
            XCTAssertEqual(json?["lat"] as? Double, 45.5)
            XCTAssertEqual(json?["lon"] as? Double, -73.57)
            return (200, [:], """
            {"type":"FeatureCollection","features":[{"type":"Feature",
             "geometry":{"type":"Point","coordinates":[-73.5665,45.5001]},
             "properties":{"id":"N1","name":"Gare Centrale","label":"Montréal","kind":"railway:station"}}]}
            """)
        }
        let here = Coordinate(latitude: 45.50189, longitude: -73.56739)
        let places = try await client.search("gare", near: here, french: true)
        XCTAssertEqual(places.first?.name, "Gare Centrale")
    }

    func testErrorsAndUnchangedClosures() async throws {
        let client = ServerClient(server: ServerAddress("https://map.example.ca")!, configuration: .stubbed)
        Stub.respond = { _, _ in (422, [:], #"{"error":{"code":"outside_region","message":"No"}}"#) }
        do {
            _ = try await client.route(body: Data())
            XCTFail("Expected an error")
        } catch { XCTAssertEqual(error as? ServerError, .outsideRegion) }

        Stub.respond = { request, _ in
            request.value(forHTTPHeaderField: "If-None-Match") == "\"v1\""
                ? (304, [:], "")
                : (200, ["ETag": "\"v1\""], #"{"type":"FeatureCollection","features":[]}"#)
        }
        let first = try await client.closures()
        XCTAssertNotNil(first)
        let second = try await client.closures()
        XCTAssertNil(second)
    }
}

/// Answers requests without a network.
final class Stub: URLProtocol {
    typealias Answer = (status: Int, headers: [String: String], body: String)
    nonisolated(unsafe) static var respond: ((URLRequest, Data) -> Answer)?

    override class func canInit(with _: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        var body = request.httpBody ?? Data()
        if let stream = request.httpBodyStream {
            stream.open()
            var buffer = [UInt8](repeating: 0, count: 65536)
            while case let count = stream.read(&buffer, maxLength: buffer.count), count > 0 {
                body.append(buffer, count: count)
            }
        }
        let answer = Self.respond!(request, body)
        let response = HTTPURLResponse(
            url: request.url!, statusCode: answer.status, httpVersion: nil, headerFields: answer.headers
        )!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(answer.body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
}

extension URLSessionConfiguration {
    static var stubbed: URLSessionConfiguration {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [Stub.self]
        return configuration
    }
}

final class ThemeTests: XCTestCase {
    func testReadsTheSharedThemes() throws {
        // ios/MapCore/Tests/MapCoreTests/MapCoreTests.swift, five levels below the repository.
        var root = URL(fileURLWithPath: #filePath)
        for _ in 0 ..< 5 { root.deleteLastPathComponent() }
        let catalog = try ThemeCatalog(json: Data(contentsOf: root.appendingPathComponent("themes/themes.json")))

        XCTAssertEqual(catalog.themes.map(\.id), ["classic", "sunset", "circuit"])
        XCTAssertEqual(catalog.theme("sunset").variant(dark: true).style, "sunset-dark")
        XCTAssertEqual(catalog.theme("from-the-future").id, "classic")
        XCTAssertEqual(catalog.theme(nil).id, "classic")
        for id in ["grocery", "gas", "fast_food", "restaurant", "ev_charging"] {
            XCTAssertTrue(catalog.markers.contains { $0.id == id }, id)
        }
        for marker in catalog.markers {
            XCTAssertTrue(catalog.markerGroups.contains { $0.id == marker.group }, marker.id)
            XCTAssertEqual(marker.layer, "marker-" + marker.id)
            let sign = try XCTUnwrap(VectorPath(svg: marker.sign), marker.id)
            for case let .line(point) in sign.elements {
                XCTAssertTrue((0 ... 24).contains(point.x) && (0 ... 24).contains(point.y), marker.id)
            }
        }
        for theme in catalog.themes {
            for variant in [theme.light, theme.dark] {
                XCTAssertEqual(Set(variant.colors.markers.keys), Set(catalog.markers.map(\.id)), theme.id)
            }
        }
    }

    func testColors() throws {
        let color = try XCTUnwrap(HexColor("#ff8000"))
        XCTAssertEqual(color.red, 1)
        XCTAssertEqual(color.green, 0.502, accuracy: 0.001)
        XCTAssertEqual(color.blue, 0)
        for text in ["ff8000", "#ff80", "#ff800g", ""] { XCTAssertNil(HexColor(text), text) }
    }
}

final class VectorPathTests: XCTestCase {
    typealias Point = VectorPath.Point

    func testLines() {
        XCTAssertEqual(VectorPath(svg: "M1 2h3v-1L0,0zm1 1 2 2")?.elements, [
            .move(Point(1, 2)), .line(Point(4, 2)), .line(Point(4, 1)), .line(Point(0, 0)), .close,
            .move(Point(2, 3)), .line(Point(4, 5)),
        ])
        // Numbers that touch, and a command that repeats without its letter.
        XCTAssertEqual(VectorPath(svg: "M.5.5c1-1 2-1 3 0 1 1 2 1 3 0")?.elements, [
            .move(Point(0.5, 0.5)),
            .curve(Point(1.5, -0.5), Point(2.5, -0.5), to: Point(3.5, 0.5)),
            .curve(Point(4.5, 1.5), Point(5.5, 1.5), to: Point(6.5, 0.5)),
        ])
        for text in ["", "5 5", "L1 1", "M1", "M1 1Q2 2 3 3", "M1 1z4 4", "M1 1 x"] {
            XCTAssertNil(VectorPath(svg: text), text)
        }
    }

    func testArcs() throws {
        // Clockwise on a screen, where y points down, is over the top.
        try check("M0 0a3 3 0 0 1 6 0", passes: Point(3, -3))
        try check("M0 0a3 3 0 0 0 6 0", passes: Point(3, 3))
        try check("M0 0a3 3 0 1 1 3 3", passes: Point(3 + 3 * 0.5.squareRoot(), -3 * 0.5.squareRoot()))
        // Too small to reach, so it grows. The flags touch the next number.
        try check("M0 0a1 1 0 016 0", passes: Point(3, -3))
        try check("M0 0a4 2 90 0 1 4 0", passes: Point(2, -4))
    }

    private func check(_ svg: String, passes target: Point, line: UInt = #line) throws {
        var here = Point(0, 0), nearest = Double.infinity
        for case let .curve(a, b, end) in try XCTUnwrap(VectorPath(svg: svg), line: line).elements {
            for step in 0 ... 100 {
                let t = Double(step) / 100, u = 1 - t
                func mix(_ part: (Point) -> Double) -> Double {
                    u * u * u * part(here) + 3 * u * u * t * part(a) + 3 * u * t * t * part(b) + t * t * t * part(end)
                }
                nearest = min(nearest, hypot(mix(\.x) - target.x, mix(\.y) - target.y))
            }
            here = end
        }
        XCTAssertLessThan(nearest, 0.05, line: line)
    }
}

final class CameraTests: XCTestCase {
    private let start = Date(timeIntervalSince1970: 1_000_000)

    func testReadsTheCamerasOfEachRoute() {
        let answer = """
        {"code": "Ok", "routes": [
          {"distance": 9, "cameras": [
            {"id": "b", "kind": "mobile_speed", "name": "x", "distance": 700, "location": [-73, 45]},
            {"id": "c", "kind": "laser", "name": "x", "distance": 300, "location": [-73, 45]},
            {"id": "a", "kind": "red_light", "name": "x", "distance": 120.5, "location": [-73, 45]}]},
          {"distance": 9, "cameras": []},
          {"distance": 9}]}
        """
        XCTAssertEqual(RouteCamera.lists(routeResponse: Data(answer.utf8)), [
            [RouteCamera(id: "a", kind: .redLight, distance: 120.5), RouteCamera(id: "b", kind: .mobileSpeed, distance: 700)],
            [], [],
        ])
        XCTAssertEqual(RouteCamera.lists(routeResponse: Data("{}".utf8)), [])
    }

    func testWarnsFifteenSecondsAhead() {
        for (speed, distance) in [(0.0, 200.0), (10, 200), (20, 300), (30, 450), (50, 500)] {
            var alerts = CameraAlerts()
            alerts.follow([RouteCamera(id: "a", kind: .speed, distance: 2000)])
            XCTAssertNil(alerts.update(travelled: 2000 - distance - 1, speed: speed, at: start))
            XCTAssertEqual(alerts.update(travelled: 2000 - distance, speed: speed, at: start)?.isNew, true)
        }
    }

    func testShowsUntilPassedAndSpeaksOnce() {
        var alerts = CameraAlerts()
        alerts.follow([RouteCamera(id: "a", kind: .speed, distance: 1000)])
        XCTAssertEqual(alerts.update(travelled: 600, speed: 30, at: start)?.isNew, true)
        // Slower now, so the warning distance is shorter than what is left. The alert stays.
        XCTAssertEqual(alerts.update(travelled: 610, speed: 5, at: start + 1)?.isNew, false)
        XCTAssertEqual(alerts.update(travelled: 1000, speed: 5, at: start + 60)?.isNew, false)
        XCTAssertNil(alerts.update(travelled: 1001, speed: 5, at: start + 61))
    }

    func testTwoCameras() {
        var alerts = CameraAlerts()
        let near = RouteCamera(id: "a", kind: .speed, distance: 1000)
        alerts.follow([near, RouteCamera(id: "b", kind: .redLight, distance: 1020), RouteCamera(id: "c", kind: .speed, distance: 1300)])
        XCTAssertEqual(alerts.update(travelled: 850, speed: 10, at: start)?.camera, near)
        // b was due together with a, so it shows without a word. c wasn't.
        let second = alerts.update(travelled: 1010, speed: 10, at: start + 16)
        XCTAssertEqual(second?.camera.id, "b")
        XCTAssertEqual(second?.isNew, false)
        XCTAssertEqual(alerts.update(travelled: 1150, speed: 10, at: start + 30)?.isNew, true)
    }

    func testStaysQuietAfterANewRoute() {
        var alerts = CameraAlerts()
        alerts.follow([RouteCamera(id: "a", kind: .speed, distance: 100)])
        XCTAssertEqual(alerts.update(travelled: 0, speed: 10, at: start)?.isNew, true)
        alerts.follow([RouteCamera(id: "a", kind: .speed, distance: 90), RouteCamera(id: "a", kind: .speed, distance: 5000)])
        XCTAssertEqual(alerts.update(travelled: 0, speed: 10, at: start + 5)?.isNew, false)
        XCTAssertEqual(alerts.update(travelled: 4900, speed: 10, at: start + 500)?.isNew, true)
    }
}
