import CoreLocation
@preconcurrency import FerrostarCore
@preconcurrency import FerrostarCoreFFI
import MapCore
import Observation

/// The only place in the app that reads the phone's location.
///
/// It hands the location to the map on this screen and to the navigation library on this phone. What iOS itself
/// does with location while this runs is described in `PrivacyView`.
///
/// Used on the main thread only.
@Observable final class LocationService: NSObject, LocationProviding {
    private(set) var current: CLLocation?
    private(set) var authorizationStatus: CLAuthorizationStatus
    private(set) var isPrecise: Bool

    @ObservationIgnored weak var delegate: LocationManagingDelegate?
    @ObservationIgnored private let manager = CLLocationManager()
    @ObservationIgnored private var isMapVisible = false
    @ObservationIgnored private var isNavigating = false
    @ObservationIgnored private var simulation: Timer?

    override init() {
        authorizationStatus = manager.authorizationStatus
        isPrecise = manager.accuracyAuthorization == .fullAccuracy
        super.init()
        manager.delegate = self
        manager.activityType = .automotiveNavigation
    }

    var isAllowed: Bool { authorizationStatus == .authorizedWhenInUse || authorizationStatus == .authorizedAlways }
    var lastLocation: UserLocation? { current?.userLocation }
    var lastHeading: Heading? { nil }

    func askPermission() {
        if authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() }
    }

    func askForPreciseLocation() async {
        guard !isPrecise else { return }
        try? await manager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "Navigation")
    }

    /// Location runs only while the map is on screen or a trip is running.
    func setMapVisible(_ visible: Bool) {
        isMapVisible = visible
        update()
    }

    // The navigation library calls these two when a trip starts and ends.
    func startUpdating() {
        isNavigating = true
        update()
    }

    func stopUpdating() {
        isNavigating = false
        stopSimulation()
        update()
    }

    private func update() {
        guard isAllowed, isMapVisible || isNavigating, simulation == nil else {
            manager.stopUpdatingLocation()
            return
        }
        manager.desiredAccuracy = isNavigating ? kCLLocationAccuracyBestForNavigation : kCLLocationAccuracyBest
        manager.distanceFilter = isNavigating ? kCLDistanceFilterNone : 5
        manager.pausesLocationUpdatesAutomatically = !isNavigating
        // Guidance has to go on when the screen locks. iOS shows its location indicator while it does.
        manager.allowsBackgroundLocationUpdates = isNavigating
        manager.showsBackgroundLocationIndicator = isNavigating
        manager.startUpdatingLocation()
    }

    private func publish(_ location: CLLocation) {
        current = location
        delegate?.locationManager(self, didUpdateLocations: [location.userLocation])
    }

    // MARK: Simulated drive, for testing at a desk

    func simulate(_ route: Route, stepsPerSecond: Double) {
        guard var state = try? locationSimulationFromRoute(route: route, resampleDistance: 10, bias: .none) else { return }
        manager.stopUpdatingLocation()
        simulation?.invalidate()
        simulation = Timer.scheduledTimer(withTimeInterval: 1 / stepsPerSecond, repeats: true) { [weak self] _ in
            state = advanceLocationSimulation(state: state)
            self?.publish(state.currentLocation.clLocation)
        }
    }

    private func stopSimulation() {
        simulation?.invalidate()
        simulation = nil
    }
}

extension LocationService: CLLocationManagerDelegate {
    func locationManager(_: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard simulation == nil, let location = locations.last, location.horizontalAccuracy >= 0 else { return }
        publish(location)
    }

    func locationManager(_: CLLocationManager, didFailWithError _: Error) {
        // iOS keeps trying, for example after a tunnel. A denied permission arrives in the next method.
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        authorizationStatus = manager.authorizationStatus
        isPrecise = manager.accuracyAuthorization == .fullAccuracy
        if !isAllowed { current = nil }
        update()
    }
}

extension CLLocation {
    var place: Coordinate { Coordinate(latitude: coordinate.latitude, longitude: coordinate.longitude) }
}

extension Coordinate {
    var cl: CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: latitude, longitude: longitude) }
}

extension GeographicCoordinate {
    var place: Coordinate { Coordinate(latitude: lat, longitude: lng) }
}
