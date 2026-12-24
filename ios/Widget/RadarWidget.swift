import ActivityKit
import SwiftUI
import WidgetKit

@main
struct IGeoWidgets: WidgetBundle {
    var body: some Widget { RadarWidget() }
}

struct RadarWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RadarActivity.self) { context in
            RadarBanner(state: context.state, isStale: context.isStale)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) { RadarBanner(state: context.state, isStale: context.isStale) }
            } compactLeading: {
                RadarIcon(isNear: context.state.isNear)
            } compactTrailing: {
                Text(context.state.distance).monospacedDigit().opacity(context.isStale ? 0.35 : 1)
            } minimal: {
                RadarIcon(isNear: context.state.isNear)
            }
        }
    }
}
