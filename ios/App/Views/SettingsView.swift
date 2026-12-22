import MapCore
import MapLibre
import SwiftUI

struct SettingsView: View {
    let model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var address = ""
    @State private var clearedCache = false

    var body: some View {
        @Bindable var settings = model.settings
        NavigationStack {
            Form {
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
                        Text("Enter an address that starts with https://").foregroundStyle(.red)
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
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
        .onAppear { address = model.settings.server.url.absoluteString }
    }

    private func saveAddress() {
        if let server = ServerAddress(address) { model.use(server) }
    }
}

private struct DataView: View {
    let feed: ClosureFeed

    var body: some View {
        List {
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
                        case "disabled": Text("Not available").foregroundStyle(.orange)
                        default: Text("Out of date").foregroundStyle(.orange)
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
        .navigationTitle("About the data")
        .navigationBarTitleDisplayMode(.inline)
    }
}
