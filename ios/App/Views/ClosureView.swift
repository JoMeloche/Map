import MapCore
import SwiftUI

/// One closure, with who published it and when, because the publishers don't guarantee accuracy.
struct ClosureView: View {
    let closure: RoadClosure
    let source: ClosureSource?
    @Environment(\.dismiss) private var dismiss
    @Environment(\.look) private var look

    var body: some View {
        NavigationStack {
            List {
                Group {
                    Section {
                        Label(severity, systemImage: closure.severity == .closed
                            ? "exclamationmark.octagon.fill" : "exclamationmark.triangle.fill")
                            .foregroundStyle(closure.severity == .closed ? look.closed : look.partial)
                            .font(.headline)
                        // The publisher's own words, in the publisher's language.
                        if !closure.title.isEmpty { Text(verbatim: closure.title) }
                        if !closure.details.isEmpty, closure.details != closure.title { Text(verbatim: closure.details) }
                    }
                    Section {
                        if let start = closure.startsAt { LabeledContent("Since", value: start.formatted(.dateTime.day().month().year())) }
                        if let end = closure.endsAt { LabeledContent("Until", value: end.formatted(.dateTime.day().month().year())) }
                        LabeledContent("Source", value: source?.name ?? closure.source)
                        if let updated = closure.updatedAt ?? source?.updatedAt {
                            LabeledContent("Updated", value: updated.formatted(.relative(presentation: .named)))
                        }
                    } footer: {
                        Text("Public data can be wrong or late. Follow the signs on the road.")
                    }
                }
                .listRowBackground(look.row)
            }
            .themedPage(look)
            .navigationTitle(closure.road.map { Text(verbatim: $0) } ?? Text("Closure"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }

    private var severity: LocalizedStringKey {
        switch closure.severity {
        case .closed: "Road closed"
        case .partial: "Some lanes closed"
        case .info: "Road work or event"
        }
    }
}
