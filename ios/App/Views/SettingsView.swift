import MapCore
import MapLibre
import SwiftUI

struct SettingsView: View {
    let model: AppModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.look) private var look
    @Environment(\.colorScheme) private var colorScheme
    @State private var address = ""
    @State private var clearedCache = false

    var body: some View {
        @Bindable var settings = model.settings
        NavigationStack {
            Form {
                Group {
                    Section("Theme") {
                        ForEach(ThemeCatalog.bundled.themes) { themeRow($0) }
                        Picker("Light or dark", selection: $settings.appearance) {
                            ForEach(Appearance.allCases, id: \.self) { Text($0.name).tag($0) }
                        }
                        // A new one for each theme: the menu keeps the tint it was made with.
                        .id(model.settings.theme.id)
                        .accessibilityIdentifier("appearance")
                    }
                    Section {
                        ForEach(ThemeCatalog.bundled.markerGroups) { markerGroup($0) }
                    } header: {
                        Text("Always show on the map")
                    } footer: {
                        Text("Zoom in to a city to see them. Tap one for directions.")
                    }
                    Section("Routes") {
                        Toggle("Avoid tolls", isOn: $settings.avoidTolls)
                        Toggle("Avoid highways", isOn: $settings.avoidHighways)
                        Toggle("Avoid ferries", isOn: $settings.avoidFerries)
                        Picker("Distances", selection: $settings.miles) {
                            Text("Kilometres").tag(false)
                            Text("Miles").tag(true)
                        }
                    }
                    Section {
                        Toggle("Camera alerts", isOn: $settings.cameraAlerts)
                    } footer: {
                        Text("Warns you about speed and red-light cameras during a trip. The list isn’t complete.")
                    }
                    Section {
                        NavigationLink("What leaves this phone") { PrivacyView() }
                        Button("Clear saved map tiles") {
                            MLNOfflineStorage.shared.clearAmbientCache { error in
                                Task { @MainActor in clearedCache = error == nil }
                            }
                        }
                        .disabled(clearedCache)
                    } header: {
                        Text("Privacy")
                    } footer: {
                        Text("Searches and trips are never saved. Map tiles are kept on this phone to save data, and show which areas you looked at.")
                    }
                    Section {
                        TextField(text: $address) { Text(verbatim: "https://") }
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .onSubmit(saveAddress)
                        if ServerAddress(address) == nil {
                            Text("Enter an address that starts with https://").foregroundStyle(look.closed)
                        } else if ServerAddress(address) != model.settings.server {
                            Button("Use this server", action: saveAddress)
                        }
                    } header: {
                        Text("Server")
                    } footer: {
                        Text("Maps, search, routes and closures all come from this server. It sees where each trip starts and ends.")
                    }
                    Section("About") {
                        NavigationLink("About the data") { DataView(feed: model.closures, client: model.client) }
                        NavigationLink("Safety notice") { SafetyNotice().padding().navigationTitle("Safety notice") }
                    }
                }
                .listRowBackground(look.row)
            }
            .themedPage(look)
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
        .onAppear { address = model.settings.server.url.absoluteString }
    }

    private func themeRow(_ theme: Theme) -> some View {
        let isChosen = theme == model.settings.theme
        let preview = Look(theme, dark: colorScheme == .dark)
        return Button { model.settings.themeID = theme.id } label: {
            HStack(spacing: 12) {
                HStack(spacing: 0) {
                    preview.accent
                    Color(preview.map.route)
                    preview.closed
                }
                .frame(width: 48, height: 28)
                .clipShape(.rect(cornerRadius: min(preview.radius, 14)))
                .accessibilityHidden(true)
                Text(verbatim: theme.name.text(french: Preferences.isFrench))
                Spacer()
                if isChosen { Image(systemName: "checkmark").foregroundStyle(look.accent) }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("theme-\(theme.id)")
        .accessibilityAddTraits(isChosen ? .isSelected : [])
    }

    private func markerGroup(_ group: MarkerGroup) -> some View {
        let categories = ThemeCatalog.bundled.markers.filter { $0.group == group.id }
        let shown = categories.filter { model.settings.shownMarkers.contains($0.id) }.count
        return DisclosureGroup {
            ForEach(categories) { markerRow($0) }
        } label: {
            HStack {
                Text(verbatim: group.name.text(french: Preferences.isFrench))
                    .accessibilityIdentifier("markers-\(group.id)")
                Spacer()
                if shown > 0 { Text("\(shown) on").foregroundStyle(.secondary) }
            }
        }
    }

    private func markerRow(_ category: MarkerCategory) -> some View {
        Toggle(isOn: Binding {
            model.settings.shownMarkers.contains(category.id)
        } set: { isOn in
            var shown = model.settings.shownMarkers
            if isOn { shown.insert(category.id) } else { shown.remove(category.id) }
            model.settings.shownMarkers = shown
        }) {
            Label {
                Text(verbatim: category.name.text(french: Preferences.isFrench))
            } icon: {
                MarkerSign(sign: VectorPath(svg: category.sign))
                    .stroke(look.markerSign, style: StrokeStyle(lineWidth: 1.6, lineCap: .round, lineJoin: .round))
                    .frame(width: 17, height: 17)
                    .frame(width: 28, height: 28)
                    .background(look.markers[category.id] ?? look.accent, in: .circle)
            }
        }
        .accessibilityIdentifier("marker-\(category.id)")
    }

    private func saveAddress() {
        if let server = ServerAddress(address) { model.use(server) }
    }
}

/// The symbol of a marker category, the same as on the map.
private struct MarkerSign: Shape {
    let sign: VectorPath?

    func path(in rect: CGRect) -> Path {
        func place(_ point: VectorPath.Point) -> CGPoint {
            CGPoint(x: rect.minX + point.x / 24 * rect.width, y: rect.minY + point.y / 24 * rect.height)
        }
        var drawing = Path()
        for element in sign?.elements ?? [] {
            switch element {
            case let .move(to): drawing.move(to: place(to))
            case let .line(to): drawing.addLine(to: place(to))
            case let .curve(a, b, to): drawing.addCurve(to: place(to), control1: place(a), control2: place(b))
            case .close: drawing.closeSubpath()
            }
        }
        return drawing
    }
}

private struct DataView: View {
    let feed: ClosureFeed
    let client: ServerClient
    @Environment(\.look) private var look
    @State private var cameraSources: [ClosureSource] = []

    var body: some View {
        List {
            Group {
                Section("Map, search and routes") {
                    Text(verbatim: "© OpenStreetMap contributors, ODbL")
                    Link("openstreetmap.org/copyright", destination: URL(string: "https://www.openstreetmap.org/copyright")!)
                }
                Section("Closures") {
                    ForEach(feed.sources, content: row)
                }
                if !cameraSources.isEmpty {
                    Section("Speed and red-light cameras") { ForEach(cameraSources, content: row) }
                }
                Section("Software") {
                    Text(verbatim: "MapLibre Native, BSD 2-Clause")
                    Text(verbatim: "Ferrostar, BSD 3-Clause")
                }
            }
            .listRowBackground(look.row)
        }
        .themedPage(look)
        .navigationTitle("About the data")
        .navigationBarTitleDisplayMode(.inline)
        .task { cameraSources = await (try? client.cameraSources()) ?? [] }
    }

    private func row(_ source: ClosureSource) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: source.name).font(.headline)
            Text(verbatim: source.attribution).font(.subheadline)
            switch source.status {
            case "ok": EmptyView()
            case "disabled": Text("Not available").foregroundStyle(look.partial)
            default: Text("Out of date").foregroundStyle(look.partial)
            }
            if let updated = source.updatedAt {
                Text("Updated \(updated.formatted(.relative(presentation: .named)))")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
    }
}
