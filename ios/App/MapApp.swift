import MapCore
import MapLibre
import SwiftUI

@main struct MapApp: App {
    @State private var model: AppModel

    init() {
        // The map library must use the guarded session from its first request on.
        MLNNetworkConfiguration.sharedManager.sessionConfiguration = ServerOnly.sessionConfiguration
        // Its tile cache shows which areas were viewed, so it stays out of iCloud backups.
        var cache = MLNOfflineStorage.shared.databaseURL.deletingLastPathComponent()
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? cache.setResourceValues(values)

        _model = State(initialValue: AppModel())
    }

    var body: some Scene {
        WindowGroup { HomeView(model: model) }
    }
}
