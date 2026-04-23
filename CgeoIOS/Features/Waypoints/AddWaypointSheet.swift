import SwiftUI
import CoreLocation

struct AddWaypointSheet: View {
    let coordinate: CLLocationCoordinate2D
    let onSave: (String, WaypointType, String?) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var name: String = ""
    @State private var type: WaypointType = .userNote
    @State private var note: String = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Waypoint") {
                    TextField("Name", text: $name)
                    Picker("Type", selection: $type) {
                        ForEach(WaypointType.allCases, id: \.self) { t in
                            Text(label(for: t)).tag(t)
                        }
                    }
                }
                Section("Coordinates") {
                    LabeledContent("Lat", value: String(format: "%.6f", coordinate.latitude))
                    LabeledContent("Lon", value: String(format: "%.6f", coordinate.longitude))
                }
                Section("Note") {
                    TextField("Optional note", text: $note, axis: .vertical)
                        .lineLimit(3...6)
                }
            }
            .navigationTitle("New waypoint")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        let trimmed = name.trimmingCharacters(in: .whitespaces)
                        let finalName = trimmed.isEmpty ? "Waypoint" : trimmed
                        let finalNote = note.trimmingCharacters(in: .whitespaces)
                        onSave(finalName, type, finalNote.isEmpty ? nil : finalNote)
                        dismiss()
                    }
                }
            }
        }
    }

    private func label(for t: WaypointType) -> String {
        switch t {
        case .parking:          "Parking"
        case .stage:            "Stage"
        case .finalLocation:    "Final"
        case .trailhead:        "Trailhead"
        case .referencePoint:   "Reference"
        case .questionToAnswer: "Question"
        case .userNote:         "Note"
        }
    }
}
