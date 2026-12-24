import BackgroundTasks
import UIKit

/// Sends waiting logs while the app is not on screen.
@MainActor
enum LogSender {
    /// Also listed in project.yml, or iOS refuses it.
    nonisolated static let task = "cz.damborik.igeo.logs"

    /// iOS gives an app that is being left about half a minute more.
    static func enterBackground() {
        let app = UIApplication.shared
        var id = UIBackgroundTaskIdentifier.invalid
        func end() {
            app.endBackgroundTask(id)
            id = .invalid
        }
        id = app.beginBackgroundTask { MainActor.assumeIsolated { end() } }
        Task {
            await schedule()        // first: there may be no time left afterwards
            await LogQueue.shared.settle()
            _ = await LogQueue.shared.flush()
            await schedule()        // again: a log that was on its way may be waiting now
            end()
        }
    }

    /// iOS started the app in the background for this.
    static func run() async {
        _ = await LogQueue.shared.flush()
        await schedule()
    }

    /// Asks iOS for another try later. When it comes is up to iOS, often hours.
    private static func schedule() async {
        guard await LogQueue.shared.hasWaiting else { return }
        let request = BGAppRefreshTaskRequest(identifier: task)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }
}
