import SwiftUI
import UserNotifications

@main
struct IGeoApp: App {
    init() {
        // Must be set before launch ends, or a tap that starts the app is lost.
        UNUserNotificationCenter.current().delegate = Radar.shared
    }

    var body: some Scene {
        WindowGroup {
            #if DEBUG
            // The unit tests only need a window: the whole app made them start too late.
            if ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] == nil { RootView().background(Color.black.ignoresSafeArea()) }
            #else
            RootView().background(Color.black.ignoresSafeArea())
            #endif
        }
        .backgroundTask(.appRefresh(LogSender.task)) { await LogSender.run() }
    }
}

struct WebScreen: UIViewControllerRepresentable {
    let hub: ScreenHub
    func makeUIViewController(context: Context) -> WebViewController { WebViewController(hub: hub) }
    func updateUIViewController(_ controller: WebViewController, context: Context) {}
}
