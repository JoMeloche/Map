import Foundation
import MapCore
import Observation

/// Choices that stay on the phone. Never add a place or a trip here: iCloud backs these values up.
@Observable final class Preferences {
    static let store = UserDefaults.standard

    var avoidTolls = Preferences.store.bool(forKey: "avoidTolls") {
        didSet { Self.store.set(avoidTolls, forKey: "avoidTolls") }
    }

    var avoidHighways = Preferences.store.bool(forKey: "avoidHighways") {
        didSet { Self.store.set(avoidHighways, forKey: "avoidHighways") }
    }

    var avoidFerries = Preferences.store.bool(forKey: "avoidFerries") {
        didSet { Self.store.set(avoidFerries, forKey: "avoidFerries") }
    }

    var miles = Preferences.store.bool(forKey: "miles") {
        didSet { Self.store.set(miles, forKey: "miles") }
    }

    var hasReadNotice = Preferences.store.bool(forKey: "hasReadNotice") {
        didSet { Self.store.set(hasReadNotice, forKey: "hasReadNotice") }
    }

    var server: ServerAddress = Preferences.store.string(forKey: "server").flatMap(ServerAddress.init) ?? Preferences.defaultServer {
        didSet { Self.store.set(server.url.absoluteString, forKey: "server") }
    }

    /// Set at build time in `Config/Map.xcconfig`.
    static let defaultServer: ServerAddress = {
        let address = Bundle.main.object(forInfoDictionaryKey: "MapServerURL") as? String ?? ""
        guard let server = ServerAddress(address) else {
            fatalError("MAP_SERVER_URL in Config/Map.xcconfig is not a usable address: \(address)")
        }
        return server
    }()

    static let isFrench = Bundle.main.preferredLocalizations.first?.hasPrefix("fr") ?? false

    var routeOptions: RouteOptions {
        var options = RouteOptions()
        options.avoidTolls = avoidTolls
        options.avoidHighways = avoidHighways
        options.avoidFerries = avoidFerries
        options.miles = miles
        options.french = Self.isFrench
        return options
    }

    func distance(_ metres: Double) -> String { DistanceText.string(metres: metres, miles: miles) }
}
