import MapCore
import SwiftUI

struct SearchView: View {
    let model: AppModel
    let onChoose: (Place) -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(\.look) private var look
    @State private var text = ""
    @State private var results: [Place] = []
    @State private var failure: ServerError?
    @State private var answered = ""
    @FocusState private var isFocused: Bool

    var body: some View {
        NavigationStack {
            List {
                Group {
                    if let failure {
                        Text(failure.message).foregroundStyle(.secondary)
                    } else if results.isEmpty, answered.count >= 2 {
                        Text("Nothing found for “\(answered)”").foregroundStyle(.secondary)
                    }
                    ForEach(results) { place in
                        Button { onChoose(place) } label: { row(place) }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("result")
                    }
                }
                .listRowBackground(look.page)
            }
            .listStyle(.plain)
            .themedPage(look)
            .safeAreaInset(edge: .top) {
                TextField("Address or place", text: $text)
                    .focused($isFocused)
                    // Corrections would change street names.
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                    .padding(12)
                    .background(.quaternary, in: .rect(cornerRadius: 12))
                    .padding(.horizontal)
                    .accessibilityIdentifier("search-field")
            }
            .navigationTitle("Search")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
        .onAppear { isFocused = true }
        // A new key press cancels this task, and with it the wait or the request of the one before.
        .task(id: text) {
            do {
                try await Task.sleep(for: .milliseconds(200))
                let here = model.location.current?.place
                results = try await model.client.search(text, near: here, french: Preferences.isFrench)
                failure = nil
                answered = text
            } catch let error as ServerError {
                results = []
                failure = error
            } catch {}
        }
    }

    private func row(_ place: Place) -> some View {
        HStack {
            VStack(alignment: .leading) {
                Text(verbatim: place.name)
                if !place.label.isEmpty {
                    Text(verbatim: place.label).font(.subheadline).foregroundStyle(.secondary)
                }
            }
            Spacer()
            if let here = model.location.current?.place {
                Text(verbatim: model.settings.distance(here.distance(to: place.coordinate)))
                    .font(.subheadline).foregroundStyle(.secondary)
            }
        }
        .contentShape(.rect)
    }
}

extension ServerError {
    var message: LocalizedStringKey {
        switch self {
        case .noRoute: "No route found. The roads in between may all be closed."
        case .outsideRegion: "This is outside the area covered so far, Ontario and Quebec."
        case .rateLimited: "Too many requests. Wait a minute and try again."
        case .offline: "Can’t reach the server. Check your connection."
        case .notFound, .badRequest, .unavailable: "The server has a problem. Try again later."
        }
    }
}
