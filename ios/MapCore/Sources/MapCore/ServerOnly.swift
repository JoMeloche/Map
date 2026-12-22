import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Refuses every web request that isn't for our own server.
///
/// The app and the map library both use sessions made from `sessionConfiguration`, so a mistake in our code, a
/// map style that names another host or a new version of a library can't send anything elsewhere.
public final class ServerOnly: URLProtocol {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var _server: ServerAddress?
    nonisolated(unsafe) private static var _blocked: [String] = []

    public static var server: ServerAddress? {
        get { lock.withLock { _server } }
        set { lock.withLock { _server = newValue } }
    }

    /// Hosts that were refused since launch. Shown on the privacy screen; never leaves the phone.
    public static var blockedHosts: [String] { lock.withLock { _blocked } }

    public static var sessionConfiguration: URLSessionConfiguration {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [ServerOnly.self]
        // No cookies and no disk cache: neither the server nor someone holding the phone should be able to use
        // them to follow a person's trips.
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = 15
        return configuration
    }

    override public class func canInit(with request: URLRequest) -> Bool {
        guard let url = request.url else { return true }
        return !(server?.owns(url) ?? false)
    }

    override public class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override public func startLoading() {
        let host = request.url?.host ?? "unknown"
        Self.lock.withLock { if !Self._blocked.contains(host) { Self._blocked.append(host) } }
        client?.urlProtocol(self, didFailWithError: URLError(.appTransportSecurityRequiresSecureConnection))
    }

    override public func stopLoading() {}
}

/// Redirects are followed inside a request, where `ServerOnly` can't see them.
public final class NoForeignRedirects: NSObject, URLSessionTaskDelegate, Sendable {
    public func urlSession(
        _: URLSession, task _: URLSessionTask, willPerformHTTPRedirection _: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) {
        completionHandler(ServerOnly.canInit(with: request) ? nil : request)
    }
}
