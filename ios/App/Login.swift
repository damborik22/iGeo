import UIKit
import WebKit

/// The geocaching.com session: its cookies, shared with the app's own requests.
@MainActor
enum Account {
    private static func isOurs(_ cookie: HTTPCookie) -> Bool {
        cookie.domain == "geocaching.com" || cookie.domain.hasSuffix(".geocaching.com")
    }

    static var isSignedIn: Bool {
        HTTPCookieStorage.shared.cookies?.contains { isOurs($0) && $0.name == "gspkauth" && !$0.value.isEmpty } ?? false
    }

    static func adopt(_ cookies: [HTTPCookie]) {
        for cookie in cookies where isOurs(cookie) {
            var stored = cookie
            // Cookies without a date vanish when the app closes: keep them 30 days.
            if cookie.expiresDate == nil, var p = cookie.properties {
                p[.expires] = Date(timeIntervalSinceNow: 30 * 86_400)
                p.removeValue(forKey: .discard)
                stored = HTTPCookie(properties: p) ?? cookie
            }
            HTTPCookieStorage.shared.setCookie(stored)
        }
    }

    static func signOut() async {
        HTTPCookieStorage.shared.cookies?.filter(isOurs).forEach(HTTPCookieStorage.shared.deleteCookie)
        let store = WKWebsiteDataStore.default().httpCookieStore
        for cookie in await store.allCookies() where isOurs(cookie) { await store.deleteCookie(cookie) }
    }
}

/// geocaching.com's own sign-in page. The app never sees the password.
final class LoginViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private var done: ((Bool) -> Void)?
    private let webView = WKWebView(frame: .zero, configuration: {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        return config
    }())

    static func signIn(from presenter: UIViewController) async -> Bool {
        await withCheckedContinuation { continuation in
            let login = LoginViewController()
            login.done = { continuation.resume(returning: $0) }
            let nav = UINavigationController(rootViewController: login)
            nav.isModalInPresentation = true
            presenter.present(nav, animated: true)
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "geocaching.com"
        navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in self?.finish(false) })
        webView.frame = view.bounds
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        view.addSubview(webView)
        webView.load(URLRequest(url: URL(string: "https://www.geocaching.com/account/signin?returnUrl=%2Faccount%2Fdashboard")!))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let url = webView.url, url.host == "www.geocaching.com", !url.path.lowercased().contains("signin") else { return }
        Task {
            Account.adopt(await webView.configuration.websiteDataStore.httpCookieStore.allCookies())
            if Account.isSignedIn { finish(true) }
        }
    }

    // Google/Facebook/Apple buttons open a new window: keep it in this one.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        webView.load(action.request)
        return nil
    }

    private func finish(_ ok: Bool) {
        guard let done else { return }
        self.done = nil
        dismiss(animated: true) { done(ok) }
    }
}
