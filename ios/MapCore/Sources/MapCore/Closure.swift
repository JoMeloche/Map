import Foundation

public struct RoadClosure: Identifiable, Hashable, Sendable {
    public enum Severity: String, Sendable { case closed, partial, info }

    public var id: String
    public var geometry: Geometry
    public var source: String
    public var severity: Severity
    public var cause: String
    public var road: String?
    public var direction: String
    public var title: String
    public var details: String
    public var startsAt: Date?
    public var endsAt: Date?
    public var updatedAt: Date?

    public init(
        id: String, geometry: Geometry, source: String = "", severity: Severity = .closed, cause: String = "other",
        road: String? = nil, direction: String = "unknown", title: String = "", details: String = "",
        startsAt: Date? = nil, endsAt: Date? = nil, updatedAt: Date? = nil
    ) {
        self.id = id
        self.geometry = geometry
        self.source = source
        self.severity = severity
        self.cause = cause
        self.road = road
        self.direction = direction
        self.title = title
        self.details = details
        self.startsAt = startsAt
        self.endsAt = endsAt
        self.updatedAt = updatedAt
    }

    public func isActive(at date: Date) -> Bool {
        (startsAt.map { $0 <= date } ?? true) && (endsAt.map { $0 >= date } ?? true)
    }
}

extension RoadClosure: Decodable {
    private enum Key: String, CodingKey { case geometry, properties }
    private enum Property: String, CodingKey {
        case id, source, severity, cause, road, direction, title, description
        case startsAt = "starts_at", endsAt = "ends_at", updatedAt = "updated_at"
    }

    public init(from decoder: Decoder) throws {
        let feature = try decoder.container(keyedBy: Key.self)
        let values = try feature.nestedContainer(keyedBy: Property.self, forKey: .properties)
        try self.init(
            id: values.decode(String.self, forKey: .id),
            geometry: feature.decode(Geometry.self, forKey: .geometry),
            source: values.decode(String.self, forKey: .source),
            severity: Severity(rawValue: values.decode(String.self, forKey: .severity)) ?? .info,
            cause: values.decodeIfPresent(String.self, forKey: .cause) ?? "other",
            road: values.decodeIfPresent(String.self, forKey: .road),
            direction: values.decodeIfPresent(String.self, forKey: .direction) ?? "unknown",
            title: values.decodeIfPresent(String.self, forKey: .title) ?? "",
            details: values.decodeIfPresent(String.self, forKey: .description) ?? "",
            startsAt: values.decodeIfPresent(Date.self, forKey: .startsAt),
            endsAt: values.decodeIfPresent(Date.self, forKey: .endsAt),
            updatedAt: values.decodeIfPresent(Date.self, forKey: .updatedAt)
        )
    }
}

public struct ClosureSource: Identifiable, Hashable, Sendable, Decodable {
    public var id: String
    public var name: String
    public var attribution: String
    public var url: String?
    public var updatedAt: Date?
    public var status: String

    private enum CodingKeys: String, CodingKey {
        case id, name, attribution, url, status
        case updatedAt = "updated_at"
    }
}

public struct ClosureFeed: Sendable, Decodable {
    public var updatedAt: Date?
    public var sources: [ClosureSource]
    public var closures: [RoadClosure]

    public static let empty = ClosureFeed(updatedAt: nil, sources: [], closures: [])

    public init(updatedAt: Date?, sources: [ClosureSource], closures: [RoadClosure]) {
        self.updatedAt = updatedAt
        self.sources = sources
        self.closures = closures
    }

    private enum Key: String, CodingKey {
        case sources, features
        case updatedAt = "updated_at"
    }

    /// One malformed closure must not hide the others, so features that can't be read are skipped.
    private struct Lenient: Decodable {
        var closure: RoadClosure?
        init(from decoder: Decoder) { closure = try? RoadClosure(from: decoder) }
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: Key.self)
        updatedAt = try container.decodeIfPresent(Date.self, forKey: .updatedAt)
        sources = try container.decodeIfPresent([ClosureSource].self, forKey: .sources) ?? []
        closures = try container.decode([Lenient].self, forKey: .features).compactMap(\.closure)
    }

    public func source(of closure: RoadClosure) -> ClosureSource? {
        sources.first { $0.id == closure.source }
    }
}
