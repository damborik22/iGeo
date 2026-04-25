import SwiftUI
import SwiftData

struct CacheDetailView: View {
    let cache: Cache
    @Environment(\.modelContext) private var context
    @State private var showHint = false
    @State private var isRefreshing = false
    @State private var refreshError: String?
    @State private var showLogSheet = false

    var body: some View {
        Form {
            Section {
                LabeledContent("Code", value: cache.code)
                LabeledContent("Type", value: String(describing: cache.type))
                LabeledContent("Size", value: String(describing: cache.size))
                LabeledContent("Difficulty", value: String(format: "%.1f", cache.difficulty))
                LabeledContent("Terrain", value: String(format: "%.1f", cache.terrain))
                if let owner = cache.owner { LabeledContent("Owner", value: owner) }
            }

            Section("Coordinates") {
                LabeledContent("Lat", value: String(format: "%.6f", cache.latitude))
                LabeledContent("Lon", value: String(format: "%.6f", cache.longitude))
                NavigationLink {
                    CompassView(targetName: cache.name, targetCoordinate: cache.coordinate)
                } label: {
                    Label("Compass", systemImage: "location.north.line")
                }
                Link(destination: MapyHandoff.pointURL(cache.coordinate)) {
                    Label("Open in Mapy.com", systemImage: "map")
                }
            }

            if let short = cache.shortDescription, !short.isEmpty {
                Section("Summary") { Text(short) }
            }

            if let long = cache.longDescription, !long.isEmpty {
                Section("Description") { Text(long) }
            }

            if let hint = cache.hint, !hint.isEmpty {
                Section("Hint") {
                    Button(showHint ? "Hide" : "Show hint (ROT13)") { showHint.toggle() }
                    if showHint {
                        Text(rot13(hint))
                    }
                }
            }

            Section {
                Button {
                    showLogSheet = true
                } label: {
                    Label("Log this cache", systemImage: "square.and.pencil")
                }

                if !cache.logs.isEmpty {
                    ForEach(cache.logs.sorted(by: { $0.loggedAt > $1.loggedAt })) { log in
                        VStack(alignment: .leading, spacing: 2) {
                            HStack {
                                Text(log.type.rawValue).font(.caption.bold())
                                Spacer()
                                Text(statusLabel(log.status)).font(.caption2).foregroundStyle(.secondary)
                            }
                            Text(log.loggedAt, style: .date).font(.caption2).foregroundStyle(.secondary)
                            Text(log.text).font(.footnote)
                        }
                    }
                }
            }

            if !cache.waypoints.isEmpty {
                Section("Waypoints") {
                    ForEach(cache.waypoints) { wp in
                        VStack(alignment: .leading) {
                            Text(wp.name).font(.subheadline)
                            Text("\(wp.latitude, specifier: "%.5f"), \(wp.longitude, specifier: "%.5f")")
                                .font(.caption.monospaced())
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
        .navigationTitle(cache.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await refresh() }
                } label: {
                    if isRefreshing {
                        ProgressView()
                    } else {
                        Label("Refresh", systemImage: "arrow.clockwise")
                    }
                }
                .disabled(isRefreshing)
            }
        }
        .alert("Refresh failed", isPresented: .init(get: { refreshError != nil }, set: { if !$0 { refreshError = nil } })) {
            Button("OK") { refreshError = nil }
        } message: {
            Text(refreshError ?? "")
        }
        .sheet(isPresented: $showLogSheet) {
            LogSubmissionView(cache: cache)
        }
    }

    private func statusLabel(_ status: LogStatus) -> String {
        switch status {
        case .draft: "Draft"
        case .pendingUpload: "Pending upload"
        case .uploaded: "Uploaded"
        case .imported: "Imported"
        }
    }

    private func refresh() async {
        isRefreshing = true
        defer { isRefreshing = false }
        do {
            let parsed = try await GCClient.shared.fetchCache(code: cache.code)
            try GCCacheStore.upsert(parsed, into: context)
        } catch {
            refreshError = error.localizedDescription
        }
    }

    private func rot13(_ input: String) -> String {
        String(input.unicodeScalars.map { scalar -> Character in
            switch scalar.value {
            case 65...90:  return Character(UnicodeScalar((scalar.value - 65 + 13) % 26 + 65)!)
            case 97...122: return Character(UnicodeScalar((scalar.value - 97 + 13) % 26 + 97)!)
            default:       return Character(scalar)
            }
        })
    }
}
