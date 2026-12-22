import CoreLocation
@preconcurrency import FerrostarCoreFFI
import Foundation
import MapCore
import Observation

@MainActor @Observable final class AppModel {
    enum Planning {
        case none, loading
        case ready(RoutePlan)
        case failed(ServerError)
    }

    let settings: Preferences
    let location: LocationService
    let navigator: Navigator

    private(set) var closures = ClosureFeed.empty {
        didSet { activeClosures = closures.closures.filter { $0.isActive(at: Date()) } }
    }

    /// The closures to draw. Kept, because the map asks for them each time the car moves.
    private(set) var activeClosures: [RoadClosure] = []
    /// False when the last refresh failed, so that the map can say its closures may be out of date.
    private(set) var closuresAreFresh = true
    private(set) var place: Place?
    private(set) var planning = Planning.none
    var selectedRoute = 0
    var selectedClosure: RoadClosure?
    var camera = CameraRequest(.region)
    /// Whether the map moves along with the driver. Dragging the map turns it off.
    var isFollowing = false

    @ObservationIgnored private let planner: RoutePlanner
    @ObservationIgnored private var refresh: Task<Void, Never>?
    @ObservationIgnored private var work: Task<Void, Never>?

    var client: ServerClient { planner.client }

    init() {
        let settings = Preferences()
        // Before anything can make a request.
        ServerOnly.server = settings.server
        let location = LocationService()
        let planner = RoutePlanner(client: ServerClient(server: settings.server))
        self.settings = settings
        self.location = location
        self.planner = planner
        navigator = Navigator(planner: planner, location: location, settings: settings)
    }

    // MARK: Server

    func use(_ server: ServerAddress) {
        guard server != settings.server else { return }
        close()
        settings.server = server
        ServerOnly.server = server
        planner.client = ServerClient(server: server)
        closures = .empty
        startRefreshing()
    }

    /// Fetches every closure in the region, every two minutes. The server never learns which ones matter here.
    func startRefreshing() {
        refresh?.cancel()
        refresh = Task {
            while !Task.isCancelled {
                do {
                    if let feed = try await client.closures() { closures = feed }
                    closuresAreFresh = true
                    navigator.update(closures)
                } catch is CancellationError {
                    return
                } catch {
                    closuresAreFresh = false
                }
                try? await Task.sleep(for: .seconds(120))
            }
        }
    }

    func stopRefreshing() { refresh?.cancel() }

    // MARK: Places and routes

    func show(_ place: Place) {
        close()
        self.place = place
        camera = CameraRequest(.place(place.coordinate))
    }

    /// Looks up what is at a point that was pressed on the map.
    func showPlace(at coordinate: Coordinate) {
        guard navigator.phase == .idle else { return }
        close()
        let pin = Place(id: "pin", name: String(localized: "Dropped pin"), coordinate: coordinate)
        place = pin
        work = Task {
            guard let found = try? await client.place(at: coordinate, french: Preferences.isFrench),
                  !Task.isCancelled, place == pin
            else { return }
            // Keep the exact point: the nearest address can be down the street.
            place = Place(id: found.id, name: found.name, label: found.label, coordinate: coordinate)
        }
    }

    func close() {
        work?.cancel()
        place = nil
        planning = .none
        selectedRoute = 0
        selectedClosure = nil
    }

    func planRoute() {
        guard let place, let here = location.lastLocation else { return }
        work?.cancel()
        planning = .loading
        selectedRoute = 0
        planner.options = settings.routeOptions
        work = Task {
            do {
                let plan = try await planner.plan(from: here, to: [waypoint(place)], alternates: 2)
                guard !Task.isCancelled else { return }
                planning = .ready(plan)
                camera = CameraRequest(.fit(plan.routes.flatMap(\.geometry).map(\.place)))
            } catch {
                guard !Task.isCancelled, !(error is CancellationError) else { return }
                planning = .failed(error as? ServerError ?? .unavailable)
            }
        }
    }

    // MARK: Driving

    func drive(simulated: Bool = false) async {
        guard let place, case let .ready(plan) = planning, plan.routes.indices.contains(selectedRoute) else { return }
        if !simulated { await location.askForPreciseLocation() }
        let route = plan.routes[selectedRoute]
        // The server describes closures for the first route only.
        let known = selectedRoute == 0 ? plan.closures : .none
        do {
            try navigator.start(route, to: waypoint(place), closures: known, cameras: plan.cameras[selectedRoute], feed: closures)
        } catch {
            planning = .failed(.unavailable)
            return
        }
        if simulated { location.simulate(route, stepsPerSecond: Self.simulatedStepsPerSecond) }
        camera = CameraRequest(.drive)
    }

    func endDrive() {
        navigator.stop()
        close()
        camera = CameraRequest(.follow)
    }

    private static let simulatedStepsPerSecond: Double =
        (UserDefaults.standard.object(forKey: "simulationSpeed") == nil
            ? 2 : UserDefaults.standard.double(forKey: "simulationSpeed")).clamped(to: 0.5 ... 50)

    private func waypoint(_ place: Place) -> Waypoint {
        Waypoint(
            coordinate: GeographicCoordinate(lat: place.coordinate.latitude, lng: place.coordinate.longitude),
            kind: .break, properties: nil
        )
    }
}

private extension Comparable {
    func clamped(to range: ClosedRange<Self>) -> Self { min(max(self, range.lowerBound), range.upperBound) }
}
