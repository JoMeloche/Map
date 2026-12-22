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
                        .accessibilityIdentifier("appearance")
                    }
                    Section {
                        ForEach(ThemeCatalog.bundled.markers) { markerRow($0) }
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
                        NavigationLink("About the data") { DataView(feed: model.closures) }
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
                Image(systemName: Self.markerImages[category.id] ?? "mappin")
                    .font(.footnote)
                    .foregroundStyle(look.markerSign)
                    .frame(width: 28, height: 28)
                    .background(look.markers[category.id] ?? look.accent, in: .circle)
            }
        }
        .accessibilityIdentifier("marker-\(category.id)")
    }

    private static let markerImages = [
        "grocery": "cart.fill", "gas": "fuelpump.fill", "fast_food": "takeoutbag.and.cup.and.straw.fill",
        "restaurant": "fork.knife",
    ]

    private func saveAddress() {
        if let server = ServerAddress(address) { model.use(server) }
    }
}

private struct DataView: View {
    let feed: ClosureFeed
    @Environment(\.look) private var look

    var body: some View {
        List {
            Group {
                Section("Map, search and routes") {
                    Text(verbatim: "© OpenStreetMap contributors, ODbL")
                    Link("openstreetmap.org/copyright", destination: URL(string: "https://www.openstreetmap.org/copyright")!)
                }
                Section("Closures") {
                    ForEach(feed.sources) { source in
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
    }
}
