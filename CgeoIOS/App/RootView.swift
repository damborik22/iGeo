import SwiftUI
import SwiftData
import UniformTypeIdentifiers

struct RootView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.scenePhase) private var scenePhase
    @State private var showGPXPicker = false

    var body: some View {
        TabView {
            MapScreen()
                .tabItem { Label("Map", systemImage: "map") }

            NavigationStack {
                CacheListView()
                    .toolbar {
                        ToolbarItem(placement: .topBarTrailing) {
                            Button { showGPXPicker = true } label: {
                                Label("Import GPX", systemImage: "square.and.arrow.down")
                            }
                        }
                    }
            }
            .tabItem { Label("Caches", systemImage: "list.bullet") }

            NavigationStack {
                LoginView()
            }
            .tabItem { Label("Settings", systemImage: "gearshape") }
        }
        .fileImporter(
            isPresented: $showGPXPicker,
            allowedContentTypes: [UTType(filenameExtension: "gpx") ?? .xml],
            allowsMultipleSelection: true
        ) { result in
            guard case .success(let urls) = result else { return }
            let importer = GPXImporter()
            for url in urls {
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                do {
                    _ = try importer.importFile(at: url, into: context)
                } catch {
                    print("Import failed for \(url.lastPathComponent): \(error)")
                }
            }
        }
        .task {
            await GCLogQueue.flushPending(in: context)
        }
        .onChange(of: scenePhase) { _, newPhase in
            if newPhase == .active {
                Task { await GCLogQueue.flushPending(in: context) }
            }
        }
    }
}
