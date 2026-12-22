import Foundation

/// The one server the app talks to.
public struct ServerAddress: Hashable, Sendable {
    public let url: URL

    /// Accepts `https` addresses, and `http` only for a server on the same computer or home network.
    public init?(_ text: String) {
        var text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        while text.hasSuffix("/") { text.removeLast() }
        guard let parts = URLComponents(string: text),
              let host = parts.host, !host.isEmpty,
              parts.user == nil, parts.query == nil, parts.fragment == nil,
              parts.scheme == "https" || (parts.scheme == "http" && Self.isLocal(host)),
              let url = parts.url
        else { return nil }
        self.url = url
    }

    /// A server in development. Plain HTTP over the internet would show each trip to the network in between.
    static func isLocal(_ host: String) -> Bool {
        if host == "localhost" || host.hasSuffix(".local") { return true }
        let parts = host.split(separator: ".", omittingEmptySubsequences: false).map { UInt8($0) }
        guard parts.count == 4, !parts.contains(nil) else { return false }
        switch (parts[0]!, parts[1]!) {
        case (127, _), (10, _), (192, 168), (172, 16 ... 31): return true
        default: return false
        }
    }

    public func endpoint(_ path: String) -> URL { url.appendingPathComponent(path) }

    public func mapStyle(dark: Bool, language: String) -> URL {
        var parts = URLComponents(
            url: endpoint("map/style/\(dark ? "dark" : "light").json"), resolvingAgainstBaseURL: false
        )!
        if language == "fr" { parts.queryItems = [URLQueryItem(name: "lang", value: "fr")] }
        return parts.url!
    }

    public func owns(_ url: URL) -> Bool {
        url.scheme == self.url.scheme && url.host == self.url.host && url.port == self.url.port
    }
}
