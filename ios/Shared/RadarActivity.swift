import ActivityKit
import SwiftUI

/// Radar on the lock screen: the nearest cache not found yet, how far and which way.
/// The app fills in the texts (RadarDisplay.swift), the widget only draws them.
struct RadarActivity: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var name: String
        var distance: String
        var direction: String       // N, NE, … in the app's language
        var isNear = false          // within the radar's radius
    }
}

struct RadarBanner: View {
    let state: RadarActivity.ContentState
    let isStale: Bool               // the app has not reported for a while

    var body: some View {
        HStack(spacing: 14) {
            RadarIcon(isNear: state.isNear).font(.title2)
            Text(state.name).font(.headline).lineLimit(2)
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 0) {
                Text(state.distance).font(.system(.title, design: .rounded).bold()).monospacedDigit().lineLimit(1)
                Text(state.direction).font(.subheadline).foregroundStyle(.secondary)
            }
            .opacity(isStale ? 0.35 : 1)
        }
        .padding(16)
    }
}

struct RadarIcon: View {
    let isNear: Bool
    var body: some View {
        Image(systemName: "dot.radiowaves.left.and.right")
            .foregroundStyle(isNear ? Color.orange : Color.green)
            .accessibilityLabel("Radar")
    }
}
