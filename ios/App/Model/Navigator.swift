import Combine
import CoreLocation
@preconcurrency import FerrostarCore
@preconcurrency import FerrostarCoreFFI
import Foundation
import MapCore
import Observation

/// A trip in progress: turn-by-turn state, rerouting and closure alerts.
@MainActor @Observable final class Navigator {
    enum Phase { case idle, driving, arrived }

    private(set) var phase = Phase.idle
    private(set) var state: NavigationState?
    private(set) var route: Route?
    private(set) var closuresOnRoute: [ClosureOnRoute] = []
    private(set) var alert: ClosureOnRoute?
    /// The next speed or red-light camera, when it is close.
    private(set) var camera: RouteCamera?
    private(set) var isMuted = false
    /// Set for a few seconds when the route changed because a road ahead was closed.
    private(set) var didAvoidClosure = false

    @ObservationIgnored private let core: FerrostarCore
    @ObservationIgnored private let planner: RoutePlanner
    @ObservationIgnored private let location: LocationService
    @ObservationIgnored private let settings: Preferences
    @ObservationIgnored private let relay = CoreRelay()
    @ObservationIgnored private var subscription: AnyCancellable?
    /// The route as the map draws it.
    private(set) var line = RouteLine([])
    @ObservationIgnored private var alerts = ClosureAlerts()
    @ObservationIgnored private var cameraAlerts = CameraAlerts()
    @ObservationIgnored private var feed = ClosureFeed.empty
    @ObservationIgnored private var remaining: Set<String> = []
    @ObservationIgnored private var destination: Waypoint?
    /// Closures that already caused a new route request, so that one with no way around it asks only once.
    @ObservationIgnored private var handled: Set<String> = []

    private static let config = SwiftNavigationControllerConfig(
        waypointAdvance: .waypointWithinRange(100),
        stepAdvanceCondition: stepAdvanceDistanceEntryAndExit(
            distanceToEndOfStep: 30, distanceAfterEndOfStep: 5, minimumHorizontalAccuracy: 32
        ),
        arrivalStepAdvanceCondition: stepAdvanceDistanceToEndOfStep(distance: 25, minimumHorizontalAccuracy: 32),
        routeDeviationTracking: .staticThreshold(minimumHorizontalAccuracy: 25, maxAcceptableDeviation: 40),
        snappedLocationCourseFiltering: .snapToRoute
    )

    init(planner: RoutePlanner, location: LocationService, settings: Preferences) {
        self.planner = planner
        self.settings = settings
        self.location = location
        core = FerrostarCore(
            customRouteProvider: planner,
            locationProvider: location,
            navigationControllerConfig: Self.config,
            spokenInstructionObserver: SpokenInstructionObserver(synthesizer: Voice(), isMuted: false)
        )
        relay.navigator = self
        core.delegate = relay
        subscription = core.$state.receive(on: DispatchQueue.main).sink { [weak self] state in
            MainActor.assumeIsolated { self?.update(state) }
        }
    }

    func start(
        _ route: Route, to destination: Waypoint, closures: RouteClosures, cameras: [RouteCamera], feed: ClosureFeed
    ) throws {
        self.destination = destination
        self.feed = feed
        handled = []
        alerts = ClosureAlerts()
        cameraAlerts = CameraAlerts()
        try follow(route, closures: closures, cameras: cameras)
        phase = .driving
    }

    func stop() {
        core.stopNavigation()
        phase = .idle
        state = nil
        route = nil
        alert = nil
        camera = nil
        closuresOnRoute = []
        didAvoidClosure = false
        destination = nil
    }

    func toggleMute() {
        core.spokenInstructionObserver.toggleMute()
        isMuted = core.spokenInstructionObserver.isMuted
    }

    /// Takes in fresh closures, and asks for a new route if a road ahead has closed since the last one.
    func update(_ feed: ClosureFeed) {
        self.feed = feed
        guard phase == .driving else { return }
        placeClosures()
        let travelled = travelled
        let new = closuresOnRoute.filter {
            $0.closure.severity == .closed && $0.along > travelled
                && !remaining.contains($0.id) && !handled.contains($0.id)
        }
        guard !new.isEmpty, let destination, let here = location.lastLocation else { return }
        handled.formUnion(new.map(\.id))
        let current = route
        Task {
            do {
                let plan = try await planner.plan(from: here, to: [destination], alternates: 0)
                // The driver may have arrived, stopped or left the route in the meantime.
                guard phase == .driving, route == current, let route = plan.routes.first else { return }
                try follow(route, closures: plan.closures, cameras: plan.cameras[0])
                if plan.closures.remaining.isEmpty { showAvoidedClosure() }
            } catch {
                // Offline: try again when the closures refresh.
                handled.subtract(new.map(\.id))
            }
        }
    }

    fileprivate func reroute(_ routes: [Route]) {
        guard phase == .driving, let route = routes.first else { return }
        let latest = planner.latest
        try? follow(route, closures: latest?.closures ?? .none, cameras: latest?.cameras.first ?? [])
    }

    // MARK: -

    /// Metres driven on the current route.
    private var travelled: Double { max(line.length - (state?.currentProgress?.distanceRemaining ?? line.length), 0) }

    private func follow(_ route: Route, closures: RouteClosures, cameras: [RouteCamera]) throws {
        try core.startNavigation(route: route)
        self.route = route
        line = RouteLine(route.geometry.map(\.place))
        cameraAlerts.follow(cameras)
        camera = nil
        remaining = Set(closures.remaining)
        placeClosures()
    }

    private func placeClosures() {
        closuresOnRoute = line.closures(feed.closures, known: remaining)
    }

    private func update(_ state: NavigationState?) {
        guard phase == .driving, let state else { return }
        self.state = state
        if case .complete = state.tripState {
            core.stopNavigation()
            alert = nil
            camera = nil
            phase = .arrived
            return
        }
        alert = alerts.current(closuresOnRoute, travelled: travelled)
        if let alert, alerts.shouldAnnounce(alert) {
            announce(alert.closure.severity == .closed
                ? String(localized: "Road closed ahead.")
                : String(localized: "Lane closure ahead."))
        }
        updateCamera()
    }

    private func updateCamera() {
        let due = settings.cameraAlerts
            ? cameraAlerts.update(travelled: travelled, speed: max(location.current?.speed ?? 0, 0)) : nil
        camera = due?.camera
        if let due, due.isNew { announce(due.camera.kind.warning) }
    }

    /// Speaks after the instruction that is being spoken, if any, and not at all while the voice is off.
    private func announce(_ text: String) {
        core.spokenInstructionObserver.spokenInstructionTriggered(SpokenInstruction(
            text: text, ssml: nil, triggerDistanceBeforeManeuver: 0, utteranceId: UUID()
        ))
    }

    private func showAvoidedClosure() {
        didAvoidClosure = true
        Task {
            try? await Task.sleep(for: .seconds(8))
            didAvoidClosure = false
        }
    }
}

extension RouteCamera.Kind {
    /// On the screen and spoken.
    var warning: String {
        switch self {
        case .redLight: String(localized: "Red-light camera ahead")
        case .speed: String(localized: "Speed camera ahead")
        case .speedAndRedLight: String(localized: "Speed and red-light camera ahead")
        case .mobileSpeed: String(localized: "Possible mobile speed camera ahead")
        }
    }
}

extension Navigator {
    /// Metres to the camera in `camera`.
    var distanceToCamera: Double? { camera.map { max($0.distance - travelled, 0) } }
}

/// The library calls its delegate from several threads. This hands the calls to the main one.
private final class CoreRelay: FerrostarCoreDelegate, @unchecked Sendable {
    weak var navigator: Navigator?

    func core(_: FerrostarCore, didStartWith _: Route) {}

    func core(
        _: FerrostarCore, correctiveActionForDeviation _: DeviationKind, remainingWaypoints waypoints: [Waypoint]
    ) -> CorrectiveAction {
        .getNewRoutes(waypoints: waypoints)
    }

    func core(_: FerrostarCore, loadedAlternateRoutes routes: [Route]) {
        Task { @MainActor [navigator] in navigator?.reroute(routes) }
    }
}
