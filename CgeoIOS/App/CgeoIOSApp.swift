import SwiftUI
import SwiftData

@main
struct CgeoIOSApp: App {
    let container = Store.makeContainer()
    @State private var locationManager = LocationManager()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(locationManager)
                .onAppear { locationManager.requestWhenInUse() }
                .onOpenURL(perform: handleIncomingURL)
        }
        .modelContainer(container)
    }

    private func handleIncomingURL(_ url: URL) {
        guard url.pathExtension.lowercased() == "gpx" else { return }
        let importer = GPXImporter()
        do {
            _ = try importer.importFile(at: url, into: container.mainContext)
        } catch {
            print("GPX import failed: \(error)")
        }
    }
}
