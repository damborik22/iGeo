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
            WebScreen()
                .ignoresSafeArea()
                .background(Color.black.ignoresSafeArea())
        }
        .backgroundTask(.appRefresh(LogSender.task)) { await LogSender.run() }
    }
}

private struct WebScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WebViewController { WebViewController() }
    func updateUIViewController(_ controller: WebViewController, context: Context) {}
}
