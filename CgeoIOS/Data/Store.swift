import Foundation
import SwiftData

enum Store {
    static let schema = Schema([
        Cache.self,
        Waypoint.self,
        LogEntry.self,
        Trackable.self,
    ])

    static func makeContainer() -> ModelContainer {
        let config = ModelConfiguration(schema: schema, isStoredInMemoryOnly: false)
        do {
            return try ModelContainer(for: schema, configurations: [config])
        } catch {
            fatalError("Failed to create SwiftData container: \(error)")
        }
    }
}
