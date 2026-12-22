import SwiftUI

/// Shown once, before the app asks for location.
struct WelcomeView: View {
    let onContinue: () -> Void
    @Environment(\.look) private var look

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Text("Before you drive").font(.largeTitle.bold())
                    Text("This app never sends your location to Google or Apple. It talks only to its own server.")
                    Text("iOS itself can still share some location data with Apple while any navigation app runs. You can turn most of that off.")
                    NavigationLink("See what leaves this phone") { PrivacyView() }
                    Divider()
                    SafetyNotice()
                }
                .padding(24)
            }
            .background(look.page ?? .clear)
            .safeAreaInset(edge: .bottom) {
                Button(action: onContinue) {
                    Text("Continue").frame(maxWidth: .infinity).foregroundStyle(look.onAccent)
                }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    .padding(24)
                    .background(.bar)
                    .accessibilityIdentifier("continue")
            }
        }
        .interactiveDismissDisabled()
    }
}

struct SafetyNotice: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Apple requires these exact words in the licence of a navigation app (Developer Program License
            // Agreement, 3.3.3 F iii). They also belong in the licence text on the App Store.
            Text(verbatim: "YOUR USE OF THIS REAL TIME ROUTE GUIDANCE APPLICATION IS AT YOUR SOLE RISK. LOCATION DATA MAY NOT BE ACCURATE.")
                .font(.callout.bold())
            if Preferences.isFrench {
                Text("Your use of this real-time route guidance app is at your sole risk. Location data may not be accurate.")
            }
            Text("Closures and directions can be wrong or out of date. Follow road signs and the law, and set your destination before you drive.")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
