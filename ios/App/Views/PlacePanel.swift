@preconcurrency import FerrostarCoreFFI
import MapCore
import SwiftUI

/// The chosen place, and the ways to get there.
struct PlacePanel: View {
    @Bindable var model: AppModel
    @Environment(\.look) private var look

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let place = model.place {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: place.name).font(.title3.bold())
                        if !place.label.isEmpty {
                            Text(verbatim: place.label).font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                    Spacer()
                    Button("Close", systemImage: "xmark.circle.fill") { model.close() }
                        .labelStyle(.iconOnly)
                        .font(.title2)
                        .foregroundStyle(.secondary)
                }
                switch model.planning {
                case .none: directions
                case .loading:
                    ProgressView("Finding routes…").frame(maxWidth: .infinity)
                case let .failed(error):
                    Label(error.message, systemImage: "exclamationmark.triangle")
                    directions
                case let .ready(plan): routes(plan)
                }
            }
        }
        .padding(16)
        .background(look.panel, in: .rect(cornerRadius: look.radius))
    }

    @ViewBuilder private var directions: some View {
        if model.location.isAllowed {
            Button { model.planRoute() } label: {
                Label("Directions", systemImage: "arrow.triangle.turn.up.right.diamond.fill")
                    .frame(maxWidth: .infinity)
                    .foregroundStyle(look.onAccent)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .disabled(model.location.current == nil)
            .accessibilityIdentifier("directions")
        } else {
            Text("Directions start from where you are. Allow location for this app in iOS Settings.")
                .font(.subheadline)
            Link("Open iOS Settings", destination: URL(string: UIApplication.openSettingsURLString)!)
        }
    }

    @ViewBuilder private func routes(_ plan: RoutePlan) -> some View {
        ForEach(plan.routes.indices, id: \.self) { index in
            Button { model.selectedRoute = index } label: { row(plan.routes[index], isSelected: index == model.selectedRoute) }
                .buttonStyle(.plain)
                .accessibilityIdentifier("route-\(index)")
                .accessibilityAddTraits(index == model.selectedRoute ? .isSelected : [])
        }
        if model.selectedRoute == 0 {
            if !plan.closures.remaining.isEmpty {
                Label("This route passes a closed road. There is no way around it.",
                      systemImage: "exclamationmark.octagon.fill")
                    .foregroundStyle(look.closed)
            } else if !plan.closures.avoided.isEmpty {
                Label("Goes around \(plan.closures.avoided.count) closed roads", systemImage: "checkmark.shield")
                    .foregroundStyle(.secondary)
            }
        }
        Text("Times don’t include traffic.").font(.footnote).foregroundStyle(.secondary)
        Button { Task { await model.drive() } } label: {
            Label("Start", systemImage: "location.north.fill")
                .frame(maxWidth: .infinity)
                .foregroundStyle(look.onAccent)
        }
        .buttonStyle(.borderedProminent)
        .controlSize(.large)
        .accessibilityIdentifier("start")
        #if DEBUG
        Button { Task { await model.drive(simulated: true) } } label: {
            Text(verbatim: "Simulate this drive (debug builds only)").frame(maxWidth: .infinity)
        }
        .accessibilityIdentifier("simulate")
        #endif
    }

    private func row(_ route: Route, isSelected: Bool) -> some View {
        HStack {
            VStack(alignment: .leading) {
                Text(TripText.duration(route.duration)).font(.headline)
                if let road = route.mainRoad {
                    Text("via \(road)").font(.subheadline).foregroundStyle(.secondary)
                }
            }
            Spacer()
            Text(verbatim: model.settings.distance(route.distance))
        }
        .padding(12)
        .background(isSelected ? look.accent.opacity(0.18) : .clear, in: .rect(cornerRadius: min(look.radius, 12)))
        .contentShape(.rect)
    }
}

enum TripText {
    static func duration(_ seconds: Double) -> String {
        Duration.seconds(max(seconds, 60)).formatted(
            .units(allowed: [.hours, .minutes], width: .abbreviated)
        )
    }
}
