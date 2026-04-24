import SwiftUI
import SwiftData

struct LogSubmissionView: View {
    let cache: Cache

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @State private var type: LogType = .found
    @State private var loggedAt: Date = .now
    @State private var text: String = ""
    @State private var isSubmitting = false
    @State private var errorMessage: String?

    private static let selectableTypes: [LogType] = [
        .found, .didNotFind, .note, .needsMaintenance, .willAttend, .attended
    ]

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Type", selection: $type) {
                        ForEach(Self.selectableTypes, id: \.self) { t in
                            Text(displayName(t)).tag(t)
                        }
                    }
                    DatePicker("Date", selection: $loggedAt, displayedComponents: [.date])
                }

                Section("Note") {
                    TextEditor(text: $text)
                        .frame(minHeight: 140)
                }

                if let errorMessage {
                    Section {
                        Text(errorMessage).foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Log \(cache.code)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Submit") {
                        Task { await submit() }
                    }
                    .disabled(isSubmitting || text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }

    private func submit() async {
        isSubmitting = true
        defer { isSubmitting = false }
        do {
            _ = try GCLogQueue.enqueue(
                type: type, text: text, loggedAt: loggedAt,
                cache: cache, in: context
            )
            await GCLogQueue.flushPending(in: context)
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func displayName(_ type: LogType) -> String {
        switch type {
        case .found: "Found it"
        case .didNotFind: "Didn't find"
        case .note: "Write note"
        case .needsMaintenance: "Needs maintenance"
        case .needsArchived: "Needs archived"
        case .ownerMaintenance: "Owner maintenance"
        case .willAttend: "Will attend"
        case .attended: "Attended"
        }
    }
}
