import ActivityKit
import UIKit

/// Keeps the radar on the lock screen up to date (Live Activity).
/// iOS lets it start only while the app is on screen and ends it after 8 hours.
@MainActor
final class RadarDisplay {
    private var activity: Activity<RadarActivity>?
    private var shown: RadarActivity.ContentState?
    private var shownAt = Date.distantPast
    private var wasStarted = false

    init() {
        clear()     // one may be left from before iOS closed the app
        NotificationCenter.default.addObserver(forName: UIApplication.willTerminateNotification, object: nil, queue: nil) { _ in Self.endNow() }
    }

    /// The app is being closed: wait for iOS, or the last distance would stay on the lock screen.
    nonisolated private static func endNow() {
        let ended = DispatchSemaphore(value: 0)
        Task.detached {
            for activity in Activity<RadarActivity>.activities { await activity.end(nil, dismissalPolicy: .immediate) }
            ended.signal()
        }
        _ = ended.wait(timeout: .now() + 2)
    }

    /// Called for every position. Most of them change nothing worth drawing.
    func show(_ state: RadarActivity.ContentState, mayStart: Bool) {
        let age = Date().timeIntervalSince(shownAt)
        guard age > 60 || (state != shown && age > 3) else { return }
        // Dimmed when no position came for two minutes.
        let content = ActivityContent(state: state, staleDate: Date(timeIntervalSinceNow: 120))
        if let activity, activity.activityState == .active || activity.activityState == .stale {
            Task { await activity.update(content) }
        } else if mayStart, !wasStarted, ActivityAuthorizationInfo().areActivitiesEnabled {
            do { activity = try Activity.request(attributes: RadarActivity(), content: content) } catch {
                #if DEBUG
                print("RADAR-CARD refused:", error)
                #endif
            }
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
