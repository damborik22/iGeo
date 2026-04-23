import SwiftUI
import MapKit
import SwiftData
import CoreLocation

struct MapScreen: View {
    @Environment(\.modelContext) private var context
    @Query private var caches: [Cache]
    @Query(filter: #Predicate<Waypoint> { $0.cache == nil })
    private var waypoints: [Waypoint]

    @State private var mapSet: MapySet = .outdoor
    @State private var pendingCoordinate: CLLocationCoordinate2D?
    @State private var showAddWaypointSheet = false

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            MapViewRepresentable(
                mapSet: mapSet,
                caches: caches,
                waypoints: waypoints,
                onLongPress: { coord in
                    pendingCoordinate = coord
                    showAddWaypointSheet = true
                }
            )
            .ignoresSafeArea()

            MapAttributionView()
                .padding(8)

            if !Secrets.hasMapyKey {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Mapy.com API key missing")
                        .font(.caption.bold())
                    Text("Add MAPY_API_KEY to Configs/Secrets.xcconfig")
                        .font(.caption2)
                }
                .padding(8)
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 8))
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .center)
            }
        }
        .safeAreaInset(edge: .top, alignment: .trailing) {
            Picker("Map set", selection: $mapSet) {
                ForEach(MapySet.allCases) { set in
                    Text(set.displayName).tag(set)
                }
            }
            .pickerStyle(.menu)
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(.ultraThinMaterial, in: Capsule())
            .padding(.trailing, 12)
            .padding(.top, 6)
        }
        .sheet(isPresented: $showAddWaypointSheet) {
            if let coord = pendingCoordinate {
                AddWaypointSheet(coordinate: coord) { name, type, note in
                    let wp = Waypoint(name: name, type: type,
                                      latitude: coord.latitude, longitude: coord.longitude,
                                      note: note)
                    context.insert(wp)
                }
            }
        }
    }
}

struct MapViewRepresentable: UIViewRepresentable {
    let mapSet: MapySet
    let caches: [Cache]
    let waypoints: [Waypoint]
    let onLongPress: (CLLocationCoordinate2D) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onLongPress: onLongPress) }

    func makeUIView(context: Context) -> MKMapView {
        let map = MKMapView()
        map.delegate = context.coordinator
        map.showsUserLocation = true
        map.showsCompass = true
        map.showsScale = true
        map.pointOfInterestFilter = .excludingAll
        map.preferredConfiguration = MKStandardMapConfiguration(emphasisStyle: .muted)
        context.coordinator.installOverlay(on: map, mapSet: mapSet)

        let longPress = UILongPressGestureRecognizer(
            target: context.coordinator,
            action: #selector(Coordinator.handleLongPress(_:))
        )
        longPress.minimumPressDuration = 0.5
        map.addGestureRecognizer(longPress)
        context.coordinator.mapView = map

        if CLLocationManager().authorizationStatus == .authorizedWhenInUse ||
           CLLocationManager().authorizationStatus == .authorizedAlways {
            map.userTrackingMode = .follow
        }
        return map
    }

    func updateUIView(_ map: MKMapView, context: Context) {
        context.coordinator.installOverlay(on: map, mapSet: mapSet)
        context.coordinator.sync(caches: caches, waypoints: waypoints, on: map)
    }

    @MainActor
    final class Coordinator: NSObject, MKMapViewDelegate {
        var mapView: MKMapView?
        private var tileOverlay: MapyTileOverlay?
        private let onLongPress: (CLLocationCoordinate2D) -> Void

        init(onLongPress: @escaping (CLLocationCoordinate2D) -> Void) {
            self.onLongPress = onLongPress
        }

        func installOverlay(on map: MKMapView, mapSet: MapySet) {
            if let existing = tileOverlay, existing.mapSet == mapSet { return }
            if let existing = tileOverlay {
                map.removeOverlay(existing)
            }
            let overlay = MapyTileOverlay(mapSet: mapSet, apiKey: Secrets.mapyAPIKey)
            map.addOverlay(overlay, level: .aboveLabels)
            tileOverlay = overlay
        }

        func sync(caches: [Cache], waypoints: [Waypoint], on map: MKMapView) {
            let existing = map.annotations.filter { !($0 is MKUserLocation) }
            map.removeAnnotations(existing)

            let cacheAnnotations = caches.map { CacheAnnotation(cache: $0) }
            let waypointAnnotations = waypoints.map { WaypointAnnotation(waypoint: $0) }
            map.addAnnotations(cacheAnnotations)
            map.addAnnotations(waypointAnnotations)
        }

        @objc func handleLongPress(_ gr: UILongPressGestureRecognizer) {
            guard gr.state == .began, let map = mapView else { return }
            let point = gr.location(in: map)
            let coord = map.convert(point, toCoordinateFrom: map)
            onLongPress(coord)
        }

        func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
            if let tile = overlay as? MKTileOverlay {
                return MKTileOverlayRenderer(tileOverlay: tile)
            }
            return MKOverlayRenderer(overlay: overlay)
        }

        func mapView(_ mapView: MKMapView, viewFor annotation: any MKAnnotation) -> MKAnnotationView? {
            if annotation is MKUserLocation { return nil }

            let identifier = "pin"
            let view = mapView.dequeueReusableAnnotationView(withIdentifier: identifier)
                as? MKMarkerAnnotationView
                ?? MKMarkerAnnotationView(annotation: annotation, reuseIdentifier: identifier)
            view.annotation = annotation
            view.canShowCallout = true

            switch annotation {
            case let c as CacheAnnotation:
                view.markerTintColor = c.cache.found ? .systemGreen : .systemOrange
                view.glyphImage = UIImage(systemName: "shippingbox.fill")
            case let w as WaypointAnnotation:
                view.markerTintColor = .systemBlue
                view.glyphImage = UIImage(systemName: w.waypoint.type == .parking ? "p.circle.fill" : "mappin")
            default:
                break
            }
            return view
        }
    }
}

final class CacheAnnotation: NSObject, MKAnnotation {
    let cache: Cache
    init(cache: Cache) { self.cache = cache }
    var coordinate: CLLocationCoordinate2D { cache.coordinate }
    var title: String? { cache.name }
    var subtitle: String? { cache.code }
}

final class WaypointAnnotation: NSObject, MKAnnotation {
    let waypoint: Waypoint
    init(waypoint: Waypoint) { self.waypoint = waypoint }
    var coordinate: CLLocationCoordinate2D { waypoint.coordinate }
    var title: String? { waypoint.name }
    var subtitle: String? { waypoint.note }
}
