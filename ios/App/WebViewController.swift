import UIKit
import WebKit

/// Hosts the shared web UI (bundled in `www`) and wires it to the native bridge.
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private var webView: WKWebView!
    private var bridge: Bridge!
    private let hub: ScreenHub
    private static let home = URL(string: "\(LocalFiles.scheme)://localhost/index.html")!

    init(hub: ScreenHub) {
        self.hub = hub
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(LocalFiles(), forURLScheme: LocalFiles.scheme)
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsInlineMediaPlayback = true
        bridge = Bridge(presenter: self, hub: hub)
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "native")

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        #if DEBUG
        webView.isInspectable = true
        #endif
        view.addSubview(webView)
        bridge.webView = webView
        hub.webView = webView
        webView.load(URLRequest(url: Self.home))
    }

    // Our own pages stay in the app; everything else opens in Safari or its app.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, url.scheme != LocalFiles.scheme || url.host != "localhost" else { return decisionHandler(.allow) }
        decisionHandler(.cancel)
        if action.targetFrame?.isMainFrame != false { openExternally(url) }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { openExternally(url) }
        return nil
    }

    private func openExternally(_ url: URL) {
        guard ["https", "http", "mailto"].contains(url.scheme ?? "") else { return }
        UIApplication.shared.open(url)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        Task { completionHandler(await ask(message)) }
    }

    private func ask(_ message: String) async -> Bool {
        // A menu may still be closing; presenting over it would fail without an answer.
        for _ in 0..<20 where presentedViewController != nil { try? await Task.sleep(for: .milliseconds(100)) }
        guard presentedViewController == nil else { return false }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        let cancel = Bundle.main.preferredLocalizations.first == "cs" ? "Zrušit" : "Cancel"
        return await withCheckedContinuation { answer in
            alert.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in answer.resume(returning: false) })
            alert.addAction(UIAlertAction(title: "OK", style: .destructive) { _ in answer.resume(returning: true) })
            present(alert, animated: true)
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.load(URLRequest(url: Self.home))
    }

    #if DEBUG
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if SelfTest.isOn { Task { await SelfTest.run(webView) } }
    }
    #endif
}
