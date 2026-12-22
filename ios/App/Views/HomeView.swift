import MapCore
import SwiftUI

struct HomeView: View {
    @Bindable var model: AppModel
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scenePhase) private var scenePhase
    @State private var isSearching = false
    @State private var showsSettings = false
    @State private var panelHeight: CGFloat = 0

    private var isDriving: Bool { model.navigator.phase != .idle }

    var body: some View {
        ZStack {
            MapView(
                content: mapContent, camera: model.camera, bottomInset: isDriving ? 110 : panelHeight,
                onFollowingChange: { model.isFollowing = $0 },
                onClosureTap: { id in
                    model.selectedClosure = id.flatMap { id in model.closures.closures.first { $0.id == id } }
                },
                onLongPress: { model.showPlace(at: $0) }
            )
            .ignoresSafeArea()

            if isDriving {
                DriveView(model: model)
            } else {
                browse
            }
        }
        .sheet(item: $model.selectedClosure) { closure in
            ClosureView(closure: closure, source: model.closures.source(of: closure))
                .presentationDetents([.medium, .large])
        }
        .sheet(isPresented: $showsSettings) { SettingsView(model: model) }
        .fullScreenCover(isPresented: .constant(!model.settings.hasReadNotice)) {
            WelcomeView { model.settings.hasReadNotice = true }
        }
        .onChange(of: scenePhase, initial: true) { _, phase in
            switch phase {
            case .active:
                model.location.setMapVisible(true)
                model.startRefreshing()
            case .background:
                model.location.setMapVisible(false)
                if !isDriving { model.stopRefreshing() }
            default: break
            }
        }
        .onChange(of: model.settings.hasReadNotice, initial: true) { _, hasRead in
            if hasRead { model.location.askPermission() }
        }
        .onChange(of: model.location.current == nil) { _, isUnknown in
            // The first position: go there, unless the person is already looking at something.
            if !isUnknown, model.place == nil, !isDriving { model.camera = CameraRequest(.follow) }
        }
        .onChange(of: model.navigator.phase) { _, phase in
            // Stop moving with the car, and show where it is relative to the destination.
            if phase == .arrived, let place = model.place { model.camera = CameraRequest(.place(place.coordinate)) }
        }
        .onChange(of: isDriving, initial: true) { _, isDriving in
            UIApplication.shared.isIdleTimerDisabled = isDriving
        }
    }

    private var mapContent: MapView.Content {
        var content = MapView.Content(styleURL: model.settings.server.mapStyle(
            dark: colorScheme == .dark, language: Preferences.isFrench ? "fr" : "en"
        ))
        content.closures = model.activeClosures
        content.destination = model.place?.coordinate
        content.location = model.location.current
        content.isDriving = isDriving
        if model.navigator.route != nil {
            content.routes = [model.navigator.line.points]
            content.location = model.navigator.state?.preferredUserLocation?.clLocation ?? content.location
        } else if case let .ready(plan) = model.planning {
            var routes = plan.routes.map { $0.geometry.map(\.place) }
            routes.insert(routes.remove(at: min(model.selectedRoute, routes.count - 1)), at: 0)
            content.routes = routes
        }
        return content
    }

    private var browse: some View {
        VStack(spacing: 12) {
            HStack(spacing: 8) {
                Button { isSearching = true } label: {
                    Label("Where to?", systemImage: "magnifyingglass")
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 16)
                        .frame(height: 50)
                        .background(.regularMaterial, in: .capsule)
                }
                .accessibilityIdentifier("search")
                RoundButton("Settings", systemImage: "gearshape") { showsSettings = true }
            }
            .foregroundStyle(.primary)

            if !model.closuresAreFresh {
                Label("Can’t reach the server. Closures may be out of date.", systemImage: "wifi.exclamationmark")
                    .font(.footnote)
                    .padding(10)
                    .background(.regularMaterial, in: .rect(cornerRadius: 12))
            }

            Spacer()

            HStack(alignment: .bottom) {
                MapCredit()
                Spacer()
                if model.location.isAllowed, !model.isFollowing {
                    RoundButton("My location", systemImage: "location") { model.camera = CameraRequest(.follow) }
                }
            }
            if model.place != nil {
                PlacePanel(model: model)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { panelHeight = $0 }
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .sheet(isPresented: $isSearching) {
            SearchView(model: model) { place in
                isSearching = false
                model.show(place)
            }
        }
    }
}

struct RoundButton: View {
    private let title: LocalizedStringKey
    private let systemImage: String
    private let action: () -> Void

    init(_ title: LocalizedStringKey, systemImage: String, action: @escaping () -> Void) {
        self.title = title
        self.systemImage = systemImage
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: systemImage)
                .labelStyle(.iconOnly)
                .font(.title3)
                .frame(width: 50, height: 50)
                .background(.regularMaterial, in: .circle)
        }
        .foregroundStyle(.primary)
    }
}

/// The credit that OpenStreetMap's licence requires on every map.
struct MapCredit: View {
    var body: some View {
        Text(verbatim: "© OpenStreetMap contributors")
            .font(.caption2)
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(.thinMaterial, in: .capsule)
    }
}
