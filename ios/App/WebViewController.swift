import UIKit
import WebKit

/// Hosts the shared web UI (bundled in `www`) and wires it to the native bridge.
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private var webView: WKWebView!
    private var bridge: Bridge!
    private static let home = URL(string: "\(LocalFiles.scheme)://localhost/index.html")!

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(LocalFiles(), forURLScheme: LocalFiles.scheme)
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsInlineMediaPlayback = true
        bridge = Bridge(presenter: self)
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
        webView.load(URLRequest(url: Self.home))
    }

    // Our own pages stay in the app; everything else opens in Safari or its app.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, url.scheme != LocalFiles.scheme else { return decisionHandler(.allow) }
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
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        let cancel = Bundle.main.preferredLocalizations.first == "cs" ? "Zrušit" : "Cancel"
        alert.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .destructive) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.load(URLRequest(url: Self.home))
    }

    #if DEBUG
    /// CI runs the app in a simulator with SELFTEST=1 and reads this line.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard ProcessInfo.processInfo.environment["SELFTEST"] == "1" else { return }
        Task {
            try? await Task.sleep(for: .seconds(6))
            let map = try? await webView.callAsyncJavaScript(Self.offlineMapTest, contentWorld: .page)
            print("OFFLINEMAP \(map as? String ?? "no result")")
            let js = """
            const out = { lang: navigator.language, map: !!state.map, tabs: document.querySelectorAll('#tabbar button').length };
            await DB.saveCache({ wp: 'GCTEST', name: 'x' }); out.db = !!(await DB.getCache('GCTEST')); await DB.deleteCache('GCTEST');
            try { out.tile = (await fetch('https://tile.openstreetmap.org/5/17/10.png')).status; } catch (e) { out.tile = String(e); }
            try { out.status = await GCNative.api('/api/status'); } catch (e) { out.status = `${e.code}: ${e.message}`; }
            try { eval('1'); out.csp = 'OFF'; } catch { out.csp = 'on'; }
            await navigator.clipboard.writeText('50.1, 14.4'); out.copy = true;
            return JSON.stringify(out);
            """
            let result = try? await webView.callAsyncJavaScript(js, contentWorld: .page)
            print("SELFTEST \(result as? String ?? "no result")")
            fflush(stdout)
        }
    }

    /// Downloads the made-up map from ios/tests/map_fixture.py with the real
    /// button (unless an earlier run stored it) and looks for its water colour.
    private static let offlineMapTest = """
        const out = { before: !!offmapMeta() };
        const wait = async (ok) => { for (let i = 0; i < 80 && !ok(); i++) await new Promise((r) => setTimeout(r, 500)); return ok(); };
        try {
          document.querySelector('[data-tab="tab-settings"]').click();
          if (!out.before) $('btn-osm-dl').click();
          out.stored = await wait(() => !!offmapMeta());
          out.status = $('osm-status').innerText;
          const r = await fetch(GCNative.offlineMap.url(), { headers: { Range: 'bytes=0-6' } });
          out.range = `${r.status} ${r.headers.get('Content-Range')} ${await r.text()}`;
          document.querySelector('[data-tab="tab-map"]').click();
          $('mapset').value = 'osm'; $('mapset').onchange({ target: $('mapset') });
          const water = () => [...document.querySelectorAll('#map canvas')].some((c) => {
            const [red, green, blue] = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data;
            return red === 128 && green === 222 && blue === 234;
          });
          out.drawn = await wait(water);
          out.credit = /OpenStreetMap/.test(document.querySelector('.leaflet-control-attribution').innerText);
        } catch (e) { out.error = String(e); }
        return JSON.stringify(out);
        """
    #endif
}
