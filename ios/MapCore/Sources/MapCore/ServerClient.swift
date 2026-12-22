import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct Place: Identifiable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var label: String
    public var coordinate: Coordinate

    public init(id: String, name: String, label: String = "", coordinate: Coordinate) {
        self.id = id
        self.name = name
        self.label = label
        self.coordinate = coordinate
    }
}

/// What the server says about closures on a route it calculated.
public struct RouteClosures: Hashable, Sendable, Decodable {
    public var avoided: [String]
    public var remaining: [String]

    public static let none = RouteClosures(avoided: [], remaining: [])

    public init(avoided: [String], remaining: [String]) {
        self.avoided = avoided
        self.remaining = remaining
    }

    /// Reads the `closures` member that the server adds to a route response.
    public init(routeResponse data: Data) {
        struct Response: Decodable { var closures: RouteClosures? }
        self = (try? JSONDecoder().decode(Response.self, from: data))?.closures ?? .none
    }
}

public struct RouteOptions: Hashable, Sendable {
    public var avoidTolls = false
    public var avoidHighways = false
    public var avoidFerries = false
    public var miles = false
    public var french = false

    public init() {}

    /// The parts of the request that the navigation library doesn't fill in itself.
    public func json(alternates: Int) -> String {
        let auto: [String: Double] = [
            "use_tolls": avoidTolls ? 0 : 0.5,
            "use_highways": avoidHighways ? 0 : 1,
            "use_ferry": avoidFerries ? 0 : 0.5,
        ]
        let values: [String: Any] = [
            "costing_options": ["auto": auto],
            "language": french ? "fr-FR" : "en-CA",
            "units": miles ? "miles" : "kilometers",
            "alternates": alternates,
        ]
        let data = try! JSONSerialization.data(withJSONObject: values, options: .sortedKeys)
        return String(decoding: data, as: UTF8.self)
    }
}

public enum ServerError: Error, Hashable, Sendable {
    case noRoute, outsideRegion, rateLimited, notFound, badRequest
    case unavailable
    /// The server could not be reached at all.
    case offline

    init(status: Int, body: Data) {
        struct Body: Decodable {
            struct Detail: Decodable { var code: String }
            var error: Detail
        }
        switch (try? JSONDecoder().decode(Body.self, from: body))?.error.code {
        case "no_route": self = .noRoute
        case "outside_region": self = .outsideRegion
        case "rate_limited": self = .rateLimited
        case "not_found": self = .notFound
        case "bad_request": self = .badRequest
        default: self = status == 429 ? .rateLimited : .unavailable
        }
    }
}

public actor ServerClient {
    public nonisolated let server: ServerAddress
    private let session: URLSession
    private var closuresTag: String?

    public init(server: ServerAddress, configuration: URLSessionConfiguration = ServerOnly.sessionConfiguration) {
        self.server = server
        session = URLSession(configuration: configuration, delegate: NoForeignRedirects(), delegateQueue: nil)
    }

    public func search(_ text: String, near: Coordinate?, french: Bool) async throws -> [Place] {
        struct Body: Encodable { var q: String; var lat, lon: Double?; var limit = 12; var lang: String }
        let query = String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(200))
        guard query.count >= 2 else { return [] }
        let near = near?.roughened
        return try await places(
            "api/search", Body(q: query, lat: near?.latitude, lon: near?.longitude, lang: french ? "fr" : "en")
        )
    }

    public func place(at coordinate: Coordinate, french: Bool) async throws -> Place? {
        struct Body: Encodable { var lat, lon: Double; var lang: String }
        return try await places(
            "api/reverse", Body(lat: coordinate.latitude, lon: coordinate.longitude, lang: french ? "fr" : "en")
        ).first
    }

    /// The current closures, or nil if nothing changed since the last call.
    public func closures() async throws -> ClosureFeed? {
        var request = URLRequest(url: server.endpoint("api/closures"))
        if let closuresTag { request.setValue(closuresTag, forHTTPHeaderField: "If-None-Match") }
        let (data, response) = try await send(request)
        if response.statusCode == 304 { return nil }
        let feed = try Self.decoder.decode(ClosureFeed.self, from: data)
        closuresTag = response.value(forHTTPHeaderField: "ETag")
        return feed
    }

    /// Who publishes the locations of the cameras.
    public func cameraSources() async throws -> [ClosureSource] {
        struct Answer: Decodable { var sources: [ClosureSource] }
        let (data, _) = try await send(URLRequest(url: server.endpoint("api/cameras")))
        return try Self.decoder.decode(Answer.self, from: data).sources
    }

    /// Posts a route request that the navigation library wrote, and returns the untouched answer.
    public func route(body: Data) async throws -> Data {
        try await post("api/route", body)
    }

    // MARK: -

    private struct Collection: Decodable {
        struct Feature: Decodable {
            struct Properties: Decodable { var id: String?; var name: String; var label: String? }
            var geometry: Geometry
            var properties: Properties
        }
        var features: [Feature]
    }

    private func places(_ path: String, _ body: some Encodable) async throws -> [Place] {
        let data = try await post(path, JSONEncoder().encode(body))
        return try Self.decoder.decode(Collection.self, from: data).features.enumerated().compactMap { index, feature in
            guard case let .point(coordinate) = feature.geometry else { return nil }
            let properties = feature.properties
            return Place(
                id: properties.id ?? "result-\(index)", name: properties.name, label: properties.label ?? "",
                coordinate: coordinate
            )
        }
    }

    private func post(_ path: String, _ body: Data) async throws -> Data {
        var request = URLRequest(url: server.endpoint(path))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        return try await send(request).0
    }

    private func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let data: Data, response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            if Task.isCancelled || (error as? URLError)?.code == .cancelled { throw CancellationError() }
            throw ServerError.offline
        }
        guard let response = response as? HTTPURLResponse else { throw ServerError.unavailable }
        guard (200 ..< 300).contains(response.statusCode) || response.statusCode == 304 else {
            throw ServerError(status: response.statusCode, body: data)
        }
        return (data, response)
    }

    static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let text = try container.decode(String.self)
            let formatter = ISO8601DateFormatter()
            if let date = formatter.date(from: text) { return date }
            formatter.formatOptions.insert(.withFractionalSeconds)
            if let date = formatter.date(from: text) { return date }
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not an ISO 8601 time")
        }
        return decoder
    }()
}
