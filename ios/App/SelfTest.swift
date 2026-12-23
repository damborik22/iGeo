#if DEBUG
import UserNotifications
import WebKit

/// CI runs the app in a simulator with SELFTEST=1 and reads the printed lines.
enum SelfTest {
    static let isOn = ProcessInfo.processInfo.environment["SELFTEST"] == "1"

    @MainActor
    static func run(_ webView: WKWebView) async {
        try? await Task.sleep(for: .seconds(6))
        await report("SELFTEST", webView, """
        const out = { lang: navigator.language, map: !!state.map, tabs: document.querySelectorAll('#tabbar button').length };
        await DB.saveCache({ wp: 'GCTEST', name: 'x' }); out.db = !!(await DB.getCache('GCTEST')); await DB.deleteCache('GCTEST');
        try { out.tile = (await fetch('https://tile.openstreetmap.org/5/17/10.png')).status; } catch (e) { out.tile = String(e); }
        try { out.status = await GCNative.api('/api/status'); } catch (e) { out.status = `${e.code}: ${e.message}`; }
        try { eval('1'); out.csp = 'OFF'; } catch { out.csp = 'on'; }
        await navigator.clipboard.writeText('50.1, 14.4'); out.copy = true;
        return JSON.stringify(out);
        """)
        // CI now sends the app to the background and moves the phone to this cache.
        await report("RADAR-ON", webView, """
        ingestCaches([{ wp: 'GCRADAR', name: 'Radar test', type: 'traditional', status: 'enabled', found: false, lat: 50.1, lon: 14.4 }], false);
        await toggleRadar();
        return JSON.stringify({ on: state.radar.on, banner: document.getElementById('map-banner')?.textContent });
        """)
    }

    static func notificationAdded(_ error: Error?) {
        guard isOn else { return }
        Task {
            try? await Task.sleep(for: .seconds(1))
            let shown = await UNUserNotificationCenter.current().deliveredNotifications()
            print("RADAR-ALERT", shown.map { "\($0.request.content.title): \($0.request.content.body)" }, error as Any)
            fflush(stdout)
        }
    }

    /// Back on screen after the alert: the web code must know about it, and radar must switch off.
    @MainActor
    static func returned(_ webView: WKWebView?, background: @escaping @MainActor () -> Bool) {
        guard isOn, Radar.shared.isOn, let webView else { return }
        Task {
            try? await Task.sleep(for: .seconds(2))
            let before = background()
            await report("RADAR-OFF", webView, """
            const known = state.radar.alerted.has('GCRADAR');
            await toggleRadar();
            return JSON.stringify({ known, on: state.radar.on });
            """)
            print("RADAR-BACKGROUND before:\(before) after:\(background())")
            fflush(stdout)
        }
    }

    @MainActor
    private static func report(_ name: String, _ webView: WKWebView, _ js: String) async {
        do { print(name, try await webView.callAsyncJavaScript(js, contentWorld: .page) as? String ?? "no result") } catch { print(name, "failed:", error) }
        fflush(stdout)
    }
}
#endif
