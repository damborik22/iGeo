import SwiftUI
import WebKit

/// A cache description: written by strangers, so in a web view of its own, without scripts.
struct HTMLView: UIViewRepresentable {
    let html: String

    func makeCoordinator() -> Links { Links() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()      // not signed in to geocaching.com
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .clear
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        guard context.coordinator.shown != html else { return }
        context.coordinator.shown = html
        view.loadHTMLString("""
        <!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; form-action 'none'">
        <style>:root{color-scheme:light dark}body{font:-apple-system-body;margin:16px;overflow-wrap:anywhere}img,table{max-width:100%;height:auto}a{color:#3d9948}</style>
        \(html)
        """, baseURL: nil)
    }

    final class Links: NSObject, WKNavigationDelegate {
        var shown: String?

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
            guard action.navigationType == .linkActivated else { return decisionHandler(action.request.url?.absoluteString == "about:blank" ? .allow : .cancel) }
            decisionHandler(.cancel)
            if let url = action.request.url, ["https", "http", "mailto"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        }
    }
}
