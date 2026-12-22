import CoreLocation
import MapCore
import MapLibre
import SwiftUI

/// The map: tiles from our server, routes, closures and the driver's position. Drawn by MapLibre, not MapKit.
struct MapView: UIViewRepresentable {
    struct Content: Equatable {
        var styleURL: URL
        /// Take effect with a new style, and every theme has its own.
        var colors = MapColors.classic
        /// The categories that always show.
        var markers: [MarkerCategory] = []
        /// The selected route comes first.
        var routes: [[Coordinate]] = []
        var closures: [RoadClosure] = []
        var destination: Coordinate?
        var location: CLLocation?
        var isDriving = false
    }

    var content: Content
    var camera: CameraRequest
    var bottomInset: CGFloat
    var onFollowingChange: (Bool) -> Void
    var onClosureTap: (String?) -> Void
    var onMarkerTap: (Place) -> Void
    var onLongPress: (Coordinate) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> MLNMapView {
        let map = MLNMapView(frame: .zero, styleURL: content.styleURL)
        map.delegate = context.coordinator
        // Without this the map view would start its own CLLocationManager.
        map.locationManager = context.coordinator.locations
        map.shouldRequestAuthorizationToUseLocationServices = false
        map.logoView.isHidden = true
        // The credits are always visible in `MapCredit` instead of behind a button.
        map.attributionButton.isHidden = true
        map.compassViewPosition = .topRight
        map.maximumZoomLevel = 19
        #if DEBUG
        // The test machines draw the map without a graphics card. At full speed, nothing else gets a turn.
        let frames = UserDefaults.standard.integer(forKey: "mapFrameRate")
        if frames > 0 {
            map.preferredFramesPerSecond = MLNMapViewPreferredFramesPerSecond(rawValue: frames)
            // For VoiceOver, the map looks up every street and place it shows. The tests would wait for that each
            // time they look for a button.
            map.accessibilityElementsHidden = true
        }
        #endif
        map.accessibilityIdentifier = "map"
        context.coordinator.addGestures(to: map)
        return map
    }

    func updateUIView(_ map: MLNMapView, context: Context) {
        context.coordinator.update(map, with: self)
    }

    @MainActor final class Coordinator: NSObject, @preconcurrency MLNMapViewDelegate {
        let locations = MapLocationFeed()
        private var view: MapView
        private var shown: Content?
        private var lastCamera: CameraRequest?
        private var lastInset: CGFloat = 0
        private var pin: MLNPointAnnotation?

        private static let closureLayers: Set<String> = ["closure-lines", "closure-points"]

        init(_ view: MapView) { self.view = view }

        func addGestures(to map: MLNMapView) {
            let tap = UITapGestureRecognizer(target: self, action: #selector(tapped))
            for case let recognizer as UITapGestureRecognizer in map.gestureRecognizers ?? [] {
                tap.require(toFail: recognizer)
            }
            map.addGestureRecognizer(tap)
            map.addGestureRecognizer(UILongPressGestureRecognizer(target: self, action: #selector(pressed)))
        }

        func update(_ map: MLNMapView, with view: MapView) {
            self.view = view
            let new = view.content

            if new.colors != shown?.colors { map.tintColor = new.colors.position }
            if new.location != shown?.location, let location = new.location {
                locations.location = location
                if !map.showsUserLocation { map.showsUserLocation = true }
            } else if new.location == nil, map.showsUserLocation {
                map.showsUserLocation = false
            }
            if map.styleURL != new.styleURL {
                map.styleURL = new.styleURL
            } else if let style = map.style {
                if new.routes != shown?.routes { drawRoutes(new.routes, in: style) }
                if new.closures != shown?.closures { drawClosures(new.closures, in: style) }
                if new.markers != shown?.markers { showMarkers(new.markers, in: style) }
            }
            if new.destination != shown?.destination || new.colors.pin != shown?.colors.pin { movePin(to: new.destination, on: map) }
            shown = new

            // The panel grows after the routes arrive, and would cover part of a route that was fitted before.
            let oldInset = lastInset
            lastInset = view.bottomInset
            var mustRefit = false
            if case .fit = view.camera.target { mustRefit = oldInset != view.bottomInset && map.userTrackingMode == .none }
            if view.camera != lastCamera || mustRefit, map.bounds.width > 0 {
                lastCamera = view.camera
                move(map, to: view.camera.target)
            }
            // Below the search field, or below the taller banner with the next turn.
            map.compassViewMargins = CGPoint(x: 12, y: new.isDriving ? 190 : 76)
        }

        // MARK: Camera

        private func move(_ map: MLNMapView, to target: CameraRequest.Target) {
            switch target {
            case .region:
                map.setCenter(CLLocationCoordinate2D(latitude: 45.2, longitude: -76.5), zoomLevel: 5, animated: false)
            case .follow:
                guard let location = view.content.location else { return }
                let camera = MLNMapCamera(
                    lookingAtCenter: location.coordinate, altitude: 3000, pitch: 0, heading: 0
                )
                map.setCamera(camera, animated: false)
                map.setUserTrackingMode(.follow, animated: false, completionHandler: nil)
            case .drive:
                guard let location = view.content.location else { return }
                let camera = MLNMapCamera(
                    lookingAtCenter: location.coordinate, altitude: 700, pitch: 50, heading: max(location.course, 0)
                )
                map.setCamera(camera, animated: false)
                map.setUserTrackingMode(.followWithCourse, animated: false, completionHandler: nil)
            case let .place(coordinate):
                map.setUserTrackingMode(.none, animated: false, completionHandler: nil)
                map.setCenter(coordinate.cl, zoomLevel: max(map.zoomLevel, 14), direction: 0, animated: true)
            case let .fit(coordinates):
                guard !coordinates.isEmpty else { return }
                map.setUserTrackingMode(.none, animated: false, completionHandler: nil)
                // Room for the search field or the banner above, and for the panel below.
                let insets = UIEdgeInsets(
                    top: map.safeAreaInsets.top + (view.content.isDriving ? 160 : 110), left: 40,
                    bottom: map.safeAreaInsets.bottom + view.bottomInset + 40, right: 40
                )
                let points = coordinates.map(\.cl)
                map.setVisibleCoordinates(points, count: UInt(points.count), edgePadding: insets, animated: true)
            }
        }

        func mapView(_: MLNMapView, didChange mode: MLNUserTrackingMode, animated _: Bool) {
            // Not during a view update, which is when this is called for our own requests.
            Task { @MainActor in view.onFollowingChange(mode != .none) }
        }

        func mapViewUserLocationAnchorPoint(_ map: MLNMapView) -> CGPoint {
            // While driving, the road ahead matters more than the road behind.
            CGPoint(x: map.bounds.midX, y: map.bounds.height * (view.content.isDriving ? 0.68 : 0.5))
        }

        // MARK: Drawing

        func mapView(_: MLNMapView, didFinishLoading style: MLNStyle) {
            addLayers(to: style)
            drawRoutes(view.content.routes, in: style)
            drawClosures(view.content.closures, in: style)
            showMarkers(view.content.markers, in: style)
        }

        /// The server's style brings the markers, hidden.
        private func showMarkers(_ shown: [MarkerCategory], in style: MLNStyle) {
            for category in ThemeCatalog.bundled.markers {
                style.layer(withIdentifier: category.layer)?.isVisible = shown.contains(category)
            }
        }

        /// Adds empty layers under the labels. `drawRoutes` and `drawClosures` fill them.
        private func addLayers(to style: MLNStyle) {
            let colors = view.content.colors
            let firstLabel = style.layers.first { $0 is MLNSymbolStyleLayer }
            func add(_ layer: MLNStyleLayer) {
                if let firstLabel { style.insertLayer(layer, below: firstLabel) } else { style.addLayer(layer) }
            }
            func line(_ id: String, _ source: MLNSource, _ color: UIColor, _ width: Double) -> MLNLineStyleLayer {
                let layer = MLNLineStyleLayer(identifier: id, source: source)
                layer.lineColor = NSExpression(forConstantValue: color)
                layer.lineWidth = NSExpression(mglJSONObject: [
                    "interpolate", ["exponential", 1.5], ["zoom"], 5, width / 2, 14, width, 18, width * 2.5,
                ] as [Any])
                layer.lineCap = NSExpression(forConstantValue: "round")
                layer.lineJoin = NSExpression(forConstantValue: "round")
                return layer
            }

            let alternatives = MLNShapeSource(identifier: "alternatives", shape: nil, options: nil)
            let route = MLNShapeSource(identifier: "route", shape: nil, options: nil)
            let closures = MLNShapeSource(identifier: "closures", shape: nil, options: nil)
            let closurePoints = MLNShapeSource(identifier: "closure-spots", shape: nil, options: nil)
            for source in [alternatives, route, closures, closurePoints] { style.addSource(source) }

            if let edge = colors.otherRouteEdge { add(line("alternative-casing", alternatives, edge, 8)) }
            add(line("alternative-lines", alternatives, colors.otherRoute, 5))
            add(line("route-casing", route, colors.routeEdge, 9))
            add(line("route-line", route, colors.route, 6))

            let color = NSExpression(mglJSONObject: [
                "match", ["get", "severity"], "closed", colors.closed, "partial", colors.partial, colors.info,
            ] as [Any])
            let closureLines = line("closure-lines", closures, .systemRed, 5)
            closureLines.lineColor = color
            closureLines.minimumZoomLevel = 8
            add(closureLines)

            let points = MLNCircleStyleLayer(identifier: "closure-points", source: closurePoints)
            points.circleColor = color
            points.circleRadius = NSExpression(mglJSONObject: [
                "interpolate", ["linear"], ["zoom"], 7, 2, 11, 4, 15, 8,
            ] as [Any])
            points.circleStrokeColor = NSExpression(forConstantValue: colors.closureEdge)
            points.circleStrokeWidth = NSExpression(forConstantValue: 1.5)
            points.minimumZoomLevel = 7
            add(points)
        }

        private func drawRoutes(_ routes: [[Coordinate]], in style: MLNStyle) {
            let lines = routes.map { MLNPolylineFeature($0) }
            (style.source(withIdentifier: "route") as? MLNShapeSource)?.shape = lines.first
            (style.source(withIdentifier: "alternatives") as? MLNShapeSource)?.shape =
                MLNShapeCollectionFeature(shapes: Array(lines.dropFirst()))
        }

        private func drawClosures(_ closures: [RoadClosure], in style: MLNStyle) {
            var lines: [MLNShape & MLNFeature] = [], points: [MLNShape & MLNFeature] = []
            for closure in closures {
                let attributes = ["id": closure.id, "severity": closure.severity.rawValue]
                var middle: Coordinate?
                switch closure.geometry {
                case let .point(point): middle = point
                case let .lines(parts):
                    for part in parts where part.count > 1 {
                        let line = MLNPolylineFeature(part)
                        line.attributes = attributes
                        lines.append(line)
                    }
                    middle = parts.first.flatMap { $0.isEmpty ? nil : $0[$0.count / 2] }
                }
                if let middle {
                    let point = MLNPointFeature()
                    point.coordinate = middle.cl
                    point.attributes = attributes
                    points.append(point)
                }
            }
            (style.source(withIdentifier: "closures") as? MLNShapeSource)?.shape =
                MLNShapeCollectionFeature(shapes: lines)
            (style.source(withIdentifier: "closure-spots") as? MLNShapeSource)?.shape =
                MLNShapeCollectionFeature(shapes: points)
        }

        private func movePin(to coordinate: Coordinate?, on map: MLNMapView) {
            if let pin { map.removeAnnotation(pin) }
            pin = coordinate.map {
                let pin = MLNPointAnnotation()
                pin.coordinate = $0.cl
                return pin
            }
            if let pin { map.addAnnotation(pin) }
        }

        func mapView(_: MLNMapView, imageFor annotation: MLNAnnotation) -> MLNAnnotationImage? {
            guard annotation === pin, let color = view.content.colors.pin else { return nil }
            return MLNAnnotationImage(image: Self.pinImage(color), reuseIdentifier: "pin-\(color)")
        }

        /// The map puts the middle of the image on the place, so the lower half is empty.
        private static func pinImage(_ color: UIColor) -> UIImage {
            UIGraphicsImageRenderer(size: CGSize(width: 32, height: 80)).image { _ in
                let tip = CGPoint(x: 16, y: 39)
                let shape = UIBezierPath()
                shape.addArc(withCenter: CGPoint(x: 16, y: 15), radius: 13, startAngle: .pi * 0.85,
                             endAngle: .pi * 0.15, clockwise: true)
                shape.addLine(to: tip)
                shape.close()
                color.setFill()
                shape.fill()
                UIColor.white.setStroke()
                shape.lineWidth = 1.5
                shape.stroke()
                UIColor.white.setFill()
                UIBezierPath(ovalIn: CGRect(x: 11, y: 10, width: 10, height: 10)).fill()
            }
        }

        // MARK: Touches

        @objc private func tapped(_ gesture: UITapGestureRecognizer) {
            guard let map = gesture.view as? MLNMapView else { return }
            let point = gesture.location(in: map)
            let finger = CGRect(x: point.x - 16, y: point.y - 16, width: 32, height: 32)
            let features = map.visibleFeatures(in: finger, styleLayerIdentifiers: Self.closureLayers)
            let closure = features.first?.attribute(forKey: "id") as? String
            if closure == nil, let place = marker(in: finger, on: map) {
                view.onMarkerTap(place)
            } else {
                view.onClosureTap(closure)
            }
        }

        private func marker(in rect: CGRect, on map: MLNMapView) -> Place? {
            let layers = Set(view.content.markers.map(\.layer))
            // An empty set would also find the streets.
            guard !layers.isEmpty,
                  let feature = map.visibleFeatures(in: rect, styleLayerIdentifiers: layers).first(where: { $0 is MLNPointFeature }),
                  let kind = feature.attribute(forKey: "kind") as? String,
                  let category = view.content.markers.first(where: { $0.id == kind })
            else { return nil }
            let single = category.single.text(french: Preferences.isFrench)
            let name = feature.attribute(forKey: "name") as? String
            var lines: [String] = []
            if name != nil { lines.append(single) }
            if let address = feature.attribute(forKey: "address") as? String { lines.append(address) }
            if let plugs = feature.attribute(forKey: "plugs") as? String { lines.append(plugs) }
            if let power = feature.attribute(forKey: "power_kw") as? Double {
                lines.append(String(localized: "Up to \(power.formatted()) kW"))
            }
            if feature.attribute(forKey: "park_ride") as? Bool == true { lines.append(String(localized: "Park and ride")) }
            return Place(
                id: feature.attribute(forKey: "id") as? String ?? kind, name: name ?? single,
                label: lines.joined(separator: "\n"),
                coordinate: Coordinate(latitude: feature.coordinate.latitude, longitude: feature.coordinate.longitude)
            )
        }

        @objc private func pressed(_ gesture: UILongPressGestureRecognizer) {
            guard gesture.state == .began, let map = gesture.view as? MLNMapView else { return }
            let coordinate = map.convert(gesture.location(in: map), toCoordinateFrom: map)
            view.onLongPress(Coordinate(latitude: coordinate.latitude, longitude: coordinate.longitude))
        }
    }
}

private extension MLNPolylineFeature {
    convenience init(_ line: [Coordinate]) {
        let points = line.map(\.cl)
        self.init(coordinates: points, count: UInt(points.count))
    }
}

/// Passes the app's location to the map view, so that the map never asks iOS for it.
final class MapLocationFeed: NSObject, MLNLocationManager {
    weak var delegate: MLNLocationManagerDelegate?
    var headingOrientation = CLDeviceOrientation.portrait
    let authorizationStatus = CLAuthorizationStatus.authorizedWhenInUse

    var location: CLLocation? { didSet { send() } }

    func startUpdatingLocation() {
        // The map view isn't ready for an answer while it is still making this call.
        DispatchQueue.main.async { [weak self] in self?.send() }
    }

    private func send() {
        if let location { delegate?.locationManager(self, didUpdate: [location]) }
    }

    func stopUpdatingLocation() {}
    func startUpdatingHeading() {}
    func stopUpdatingHeading() {}
    func requestAlwaysAuthorization() {}
    func requestWhenInUseAuthorization() {}
    func dismissHeadingCalibrationDisplay() {}
}
