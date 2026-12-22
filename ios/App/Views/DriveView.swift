@preconcurrency import FerrostarCore
@preconcurrency import FerrostarCoreFFI
import MapCore
import SwiftUI

/// Everything over the map during a trip.
struct DriveView: View {
    let model: AppModel
    @Environment(\.look) private var look
    @State private var showsSteps = false

    private var navigator: Navigator { model.navigator }

    var body: some View {
        VStack(spacing: 10) {
            if navigator.phase == .arrived {
                Spacer()
                arrived
            } else {
                banner
                notices
                Spacer()
                HStack(alignment: .bottom) {
                    VStack(alignment: .leading, spacing: 8) {
                        if let limit = SpeedLimit(annotation: navigator.state?.currentAnnotationJSON) {
                            SpeedLimitSign(limit: limit)
                        }
                        MapCredit()
                    }
                    Spacer()
                    controls
                }
                progress
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .sheet(isPresented: $showsSteps) { StepsView(model: model).themed(look) }
    }

    // MARK: Next turn

    private var banner: some View {
        let instruction = navigator.state?.currentVisualInstruction
        let content = instruction?.primaryContent
        return Button { showsSteps = true } label: {
            HStack(spacing: 16) {
                Image(systemName: ManeuverIcon.name(content?.maneuverType, content?.maneuverModifier))
                    .font(.system(size: 40, weight: .bold))
                    .frame(width: 56)
                VStack(alignment: .leading, spacing: 2) {
                    if let distance = navigator.state?.currentProgress?.distanceToNextManeuver {
                        Text(verbatim: model.settings.distance(distance)).font(.title.bold()).monospacedDigit()
                    }
                    Text(verbatim: content?.text ?? navigator.state?.currentStep?.instruction ?? "")
                        .font(.title3)
                        .lineLimit(2)
                    if let exits = content?.exitNumbers, !exits.isEmpty {
                        Text("Exit \(exits.joined(separator: ", "))").font(.headline)
                    }
                    if let second = instruction?.secondaryContent?.text, !second.isEmpty {
                        Text(verbatim: second).font(.subheadline).lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
            }
            .multilineTextAlignment(.leading)
            .padding(16)
            .foregroundStyle(look.onBanner)
            .background(look.banner, in: .rect(cornerRadius: look.radius))
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("next-turn")
        .accessibilityHint("Shows all steps")
    }

    @ViewBuilder private var notices: some View {
        if navigator.state?.isCalculatingNewRoute == true {
            notice(Text("Finding a new route…"), "arrow.triangle.2.circlepath", .blue)
        }
        if navigator.didAvoidClosure {
            notice(Text("New route around a closed road"), "checkmark.shield.fill", .green)
        }
        if let camera = navigator.camera, let distance = navigator.distanceToCamera {
            notice(
                Text(verbatim: "\(camera.kind.warning) · \(model.settings.distance(distance))"), "camera.fill", look.partial
            )
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("camera-alert")
        }
        if let alert = navigator.alert {
            let isClosed = alert.closure.severity == .closed
            Button { model.selectedClosure = alert.closure } label: {
                notice(
                    Text(isClosed ? "Road closed ahead" : "Lane closure ahead")
                        + Text(verbatim: alert.closure.road.map { " · \($0)" } ?? ""),
                    isClosed ? "exclamationmark.octagon.fill" : "exclamationmark.triangle.fill",
                    isClosed ? look.closed : look.partial
                )
            }
            // Otherwise the text takes the accent colour.
            .buttonStyle(.plain)
            .accessibilityIdentifier("closure-alert")
        }
    }

    private func notice(_ text: Text, _ systemImage: String, _ color: Color) -> some View {
        Label { text } icon: { Image(systemName: systemImage).foregroundStyle(color) }
            .font(.headline)
            .foregroundStyle(.primary)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(look.panel, in: .rect(cornerRadius: min(look.radius, 14)))
    }

    // MARK: Controls and progress

    private var controls: some View {
        VStack(spacing: 10) {
            RoundButton(
                navigator.isMuted ? "Turn voice on" : "Turn voice off",
                systemImage: navigator.isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill"
            ) { navigator.toggleMute() }
            if model.isFollowing {
                RoundButton("Show the whole route", systemImage: "point.topleft.down.to.point.bottomright.curvepath") {
                    guard let route = navigator.route else { return }
                    model.camera = CameraRequest(.fit(route.geometry.map(\.place)))
                }
            } else {
                RoundButton("Follow my position", systemImage: "location.north.line.fill") {
                    model.camera = CameraRequest(.drive)
                }
            }
        }
    }

    private var progress: some View {
        HStack {
            if let progress = navigator.state?.currentProgress {
                VStack(alignment: .leading) {
                    Text(Date(timeIntervalSinceNow: progress.durationRemaining), style: .time).font(.title2.bold())
                    Text("Without traffic").font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                VStack {
                    Text(TripText.duration(progress.durationRemaining)).font(.headline)
                    Text(verbatim: model.settings.distance(progress.distanceRemaining)).foregroundStyle(.secondary)
                }
                .monospacedDigit()
            }
            Spacer()
            Button(role: .destructive) { model.endDrive() } label: { Text("End").foregroundStyle(look.onClosed) }
                .buttonStyle(.borderedProminent)
                .tint(look.closed)
                .controlSize(.large)
                .accessibilityIdentifier("end")
        }
        .padding(16)
        .background(look.panel, in: .rect(cornerRadius: look.radius))
    }

    private var arrived: some View {
        VStack(spacing: 12) {
            Image(systemName: "flag.checkered").font(.largeTitle)
            Text("You have arrived").font(.title2.bold())
            if let place = model.place { Text(verbatim: place.name) }
            Button { model.endDrive() } label: {
                Text("Done").frame(maxWidth: .infinity).foregroundStyle(look.onAccent)
            }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .accessibilityIdentifier("done")
        }
        .padding(20)
        .frame(maxWidth: .infinity)
        .background(look.panel, in: .rect(cornerRadius: look.radius))
    }
}

/// Looks like the sign beside the road. Always black on white, also in the dark.
private struct SpeedLimitSign: View {
    let limit: SpeedLimit

    var body: some View {
        VStack(spacing: 0) {
            Text(verbatim: "MAXIMUM").font(.system(size: 9, weight: .bold))
            Text(verbatim: "\(limit.value)").font(.system(size: 28, weight: .bold))
            Text(verbatim: limit.unit).font(.system(size: 10))
        }
        .foregroundStyle(.black)
        .padding(8)
        .background(.white, in: .rect(cornerRadius: 8))
        .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(.black, lineWidth: 1.5).padding(2) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("Speed limit \(limit.value) \(limit.unit)"))
        .accessibilityIdentifier("speed-limit")
    }
}

/// The remaining turns.
private struct StepsView: View {
    let model: AppModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.look) private var look

    var body: some View {
        NavigationStack {
            List(Array((model.navigator.state?.remainingSteps ?? []).enumerated()), id: \.offset) { _, step in
                let content = step.visualInstructions.first?.primaryContent
                HStack(spacing: 14) {
                    Image(systemName: ManeuverIcon.name(content?.maneuverType, content?.maneuverModifier))
                        .font(.title2)
                        .frame(width: 36)
                    VStack(alignment: .leading) {
                        Text(verbatim: step.instruction)
                        Text(verbatim: model.settings.distance(step.distance))
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                .listRowBackground(look.row)
            }
            .themedPage(look)
            .navigationTitle("Steps")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }
}

enum ManeuverIcon {
    static func name(_ type: ManeuverType?, _ modifier: ManeuverModifier?) -> String {
        switch type {
        case .arrive: return "flag.checkered"
        case .roundabout, .rotary, .roundaboutTurn, .exitRoundabout, .exitRotary: return "arrow.counterclockwise"
        case .merge: return "arrow.triangle.merge"
        default: break
        }
        return switch modifier {
        case .uTurn: "arrow.uturn.left"
        case .left, .sharpLeft: "arrow.turn.up.left"
        case .right, .sharpRight: "arrow.turn.up.right"
        case .slightLeft: "arrow.up.left"
        case .slightRight: "arrow.up.right"
        case .straight, nil: "arrow.up"
        }
    }
}
