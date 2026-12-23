import ActivityKit
import Foundation

/// Keeps the radar on the lock screen up to date (Live Activity).
/// iOS lets it start only while the app is on screen and ends it after 8 hours.
@MainActor
final class RadarDisplay {
    private var activity: Activity<RadarActivity>?
    private var shown: RadarActivity.ContentState?
    private var shownAt = Date.distantPast
    private var wasStarted = false

    init() { clear() }      // one may be left from before iOS closed the app

    /// Called for every position. Most of them change nothing worth drawing.
    func show(_ state: RadarActivity.ContentState, mayStart: Bool) {
        let age = Date().timeIntervalSince(shownAt)
        guard age > 60 || (state != shown && age > 3) else { return }
        // Dimmed when no position came for two minutes.
        let content = ActivityContent(state: state, staleDate: Date(timeIntervalSinceNow: 120))
        if let activity, activity.activityState == .active || activity.activityState == .stale {
            Task { await activity.update(content) }
        } else if mayStart, !wasStarted, ActivityAuthorizationInfo().areActivitiesEnabled {
            activity = try? Activity.request(attributes: RadarActivity(), content: content)
            wasStarted = activity != nil     // removed by the user: do not bring it back until radar is switched on again
        } else { return }
        shown = state
        shownAt = Date()
    }

    func clear() {
        activity = nil
        shown = nil
        shownAt = .distantPast
        wasStarted = false
        let old = Activity<RadarActivity>.activities
        Task { for activity in old { await activity.end(nil, dismissalPolicy: .immediate) } }
    }
}
