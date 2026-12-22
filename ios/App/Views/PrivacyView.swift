import MapCore
import SwiftUI

/// What the app sends and what iOS sends by itself. Keep this in step with `ios/PRIVACY.md`.
struct PrivacyView: View {
    @Environment(\.look) private var look

    var body: some View {
        List {
            Group {
                Section("This app") {
                    fact("checkmark.shield.fill", .green, "Talks to one server only, the one in Settings. Requests to any other address are refused.")
                    fact("checkmark.shield.fill", .green, "Uses no Apple or Google map, search, address or traffic service, and no analytics.")
                    fact("arrow.up.circle.fill", .blue, "Sends the start and end of a trip to the server to calculate the route, and sends them again if you leave the route.")
                    fact("arrow.up.circle.fill", .blue, "Sends your rough area, rounded to about 1 km, with a search.")
                    fact("arrow.up.circle.fill", .blue, "Asks the server for the map tiles around what you look at, which shows it the area.")
                }
                Section {
                    fact("exclamationmark.triangle.fill", .orange, "To find your position quickly, iOS can ask Apple about nearby Wi-Fi networks and cell towers. That tells Apple roughly where the phone is. It can happen for any app that uses location, and we found no switch for it.")
                    fact("exclamationmark.triangle.fill", .orange, "iOS can also send Apple your GPS positions, speed and direction while you drive. Apple says this is anonymous and encrypted. You can turn it off below.")
                } header: {
                    Text("What iOS shares with Apple")
                } footer: {
                    Text("No app can prevent this. Only turning off Location Services stops most of it, and then navigation can’t work.")
                }
                Section {
                    Text("Open the Settings app, then Privacy & Security, Location Services, System Services.")
                    Text("Under Product Improvement, turn off Improve Location Accuracy, Routing & Traffic, Improve Maps and Popular Near Me.")
                    Text("Open Significant Locations & Routes and turn it off.")
                } header: {
                    Text("How to share less with Apple")
                } footer: {
                    Text("The names can differ between iOS versions.")
                }
                if !ServerOnly.blockedHosts.isEmpty {
                    Section("Refused since the app started") {
                        ForEach(ServerOnly.blockedHosts, id: \.self) { Text(verbatim: $0) }
                    }
                }
            }
            .listRowBackground(look.row)
        }
        .themedPage(look)
        .navigationTitle("What leaves this phone")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func fact(_ systemImage: String, _ color: Color, _ text: LocalizedStringKey) -> some View {
        Label { Text(text) } icon: { Image(systemName: systemImage).foregroundStyle(color) }
    }
}
