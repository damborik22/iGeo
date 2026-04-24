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
    @State private var searchTask: Task<Void, Never>?
    @State private var lastSearchedBox: GCBoundingBox?
    @State private var isSearching = false

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            MapViewRepresentable(
                mapSet: mapSet,
                caches: caches,
                waypoints: waypoints,
                onLongPress: { coord in
                    pendingCoordinate = coord
                    showAddWaypointSheet = true
                },
                onRegionChange: { bbox in
                    scheduleSearch(for: bbox)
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
        .overlay(alignment: .top) {
            if isSearching {
                HStack(spacing: 6) {
                    ProgressView().controlSize(.small)
                    Text("Searching geocaching.com…").font(.caption)
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(.ultraThinMaterial, in: Capsule())
                .padding(.top, 4)
            }
        }
    }

    private func scheduleSearch(for bbox: GCBoundingBox) {
        guard GCClient.shared.isSignedIn() else { return }
        searchTask?.cancel()
        searchTask = Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(800))
            guard !Task.isCancelled else { return }
            guard bbox != lastSearchedBox else { return }
            lastSearchedBox = bbox
            await runSearch(bbox)
        }
    }

    private func runSearch(_ bbox: GCBoundingBox) async {
        isSearching = true
        defer { isSearching = false }
        do {
            let results = try await GCClient.shared.searchMap(bbox: bbox)
            try GCCacheStore.upsertSearchResults(results, into: context)
        } catch {
            print("Map search failed: \(error.localizedDescription)")
        }
    }
}

struct MapViewRepresentable: UIViewRepresentable {
    let mapSet: MapySet
    let caches: [Cache]
    let waypoints: [Waypoint]
    let onLongPress: (CLLocationCoordinate2D) -> Void
    let onRegionChange: (GCBoundingBox) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onLongPress: onLongPress, onRegionChange: onRegionChange)
    }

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
        private let onRegionChange: (GCBoundingBox) -> Void

        init(
            onLongPress: @escaping (CLLocationCoordinate2D) -> Void,
            onRegionChange: @escaping (GCBoundingBox) -> Void
        ) {
            self.onLongPress = onLongPress
            self.onRegionChange = onRegionChange
        }

        func mapView(_ mapView: MKMapView, regionDidChangeAnimated animated: Bool) {
            let region = mapView.region
            let neLat = region.center.latitude + region.span.latitudeDelta / 2
            let swLat = region.center.latitude - region.span.latitudeDelta / 2
            let neLon = region.center.longitude + region.span.longitudeDelta / 2
            let swLon = region.center.longitude - region.span.longitudeDelta / 2
            onRegionChange(GCBoundingBox(neLat: neLat, neLon: neLon, swLat: swLat, swLon: swLon))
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
