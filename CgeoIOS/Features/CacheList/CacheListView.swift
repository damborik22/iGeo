import SwiftUI
import SwiftData

struct CacheListView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Cache.name) private var caches: [Cache]

    var body: some View {
        List {
            if caches.isEmpty {
                ContentUnavailableView(
                    "No caches yet",
                    systemImage: "shippingbox",
                    description: Text("Import a GPX file to populate this list.")
                )
            } else {
                ForEach(caches) { cache in
                    NavigationLink(value: cache) {
                        CacheRow(cache: cache)
                    }
                }
                .onDelete(perform: delete)
            }
        }
        .navigationTitle("Caches")
        .navigationDestination(for: Cache.self) { CacheDetailView(cache: $0) }
    }

    private func delete(_ offsets: IndexSet) {
        for index in offsets {
            context.delete(caches[index])
        }
    }
}

struct CacheRow: View {
    let cache: Cache
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(cache.name).font(.headline)
            HStack(spacing: 8) {
                Text(cache.code).font(.caption.monospaced())
                Text("D \(cache.difficulty, specifier: "%.1f")").font(.caption)
                Text("T \(cache.terrain, specifier: "%.1f")").font(.caption)
                Spacer()
                if cache.found {
                    Image(systemName: "checkmark.seal.fill")
                        .foregroundStyle(.green)
                        .font(.caption)
                }
            }
            .foregroundStyle(.secondary)
        }
    }
}
